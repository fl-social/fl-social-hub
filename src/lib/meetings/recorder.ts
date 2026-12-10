/** Browser-only: records a meeting's sound and hands it over a few minutes at a time for transcribing. */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp3OutputFormat, Output } from "mediabunny";
import { ensureEncoders } from "@/lib/studio/engine";
import type { MeetingLine } from "./types";

/** Seconds of sound per transcription request: well under the app's 4 MB upload limit. */
export const PIECE_SECONDS = 240;

export type Piece = { audio: Blob; offset: number; duration: number };

export const canShareTab = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
export const canRecord = () => typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

function pickMime() {
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return "";
}

/**
 * Records from the microphone ("room") or from a shared Meet/Zoom browser tab plus the microphone
 * ("online"). Every PIECE_SECONDS the piece recorder restarts so each piece is a complete file;
 * a second recorder keeps the whole meeting for download.
 */
export class MeetingRecorder {
  private ctx!: AudioContext;
  private streams: MediaStream[] = [];
  private mixed!: MediaStream;
  private piece: MediaRecorder | null = null;
  private full: MediaRecorder | null = null;
  private fullChunks: Blob[] = [];
  private mime = "";
  private pieceStart = 0; // recorded seconds at which the current piece began
  private activeMs = 0; // recorded time before the current run
  private runStart = 0; // performance.now() when the current run began (0 while paused)
  private timer = 0;
  private stopping: Promise<void> | null = null;
  /** Marks where the current piece ends (set when it's cut, before its recorder finishes). */
  private endPiece: ((at: number) => void) | null = null;
  analyser!: AnalyserNode;
  paused = false;
  /** On calls: loudness of your microphone and of the call, ten times a second of recorded time. */
  private micLv: number[] = [];
  private callLv: number[] = [];
  private sampler = 0;

  constructor(private onPiece: (p: Piece) => void, private onEnded: () => void) {}

  /** Seconds recorded so far, not counting pauses. */
  elapsed() { return (this.activeMs + (this.runStart ? performance.now() - this.runStart : 0)) / 1000; }

  async start(mode: "room" | "online") {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.streams.push(mic);
    if (mode === "online") {
      let tab: MediaStream;
      try {
        tab = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints,
          // Chrome hints: offer tabs first and keep this Tables tab out of the list.
          ...({ preferCurrentTab: false, selfBrowserSurface: "exclude", systemAudio: "include", surfaceSwitching: "include" } as object),
        } as DisplayMediaStreamOptions);
      } catch (e) {
        mic.getTracks().forEach((t) => t.stop());
        throw new Error((e as Error).name === "NotAllowedError" ? "Sharing was cancelled." : "Couldn't share the call's tab.");
      }
      if (!tab.getAudioTracks().length) {
        tab.getTracks().forEach((t) => t.stop());
        mic.getTracks().forEach((t) => t.stop());
        throw new Error("No sound came with the share. Choose the call's Chrome tab and make sure \"Also share tab audio\" is switched on.");
      }
      // Stopping the share from Chrome's bar ends the recording.
      tab.getVideoTracks()[0]?.addEventListener("ended", () => this.onEnded());
      this.streams.push(tab);
    }

    this.ctx = new AudioContext();
    const dest = this.ctx.createMediaStreamDestination();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    const own: AnalyserNode[] = [];
    for (const s of this.streams) {
      if (!s.getAudioTracks().length) continue;
      const src = this.ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks()));
      src.connect(dest);
      src.connect(this.analyser);
      const a = this.ctx.createAnalyser();
      a.fftSize = 1024;
      src.connect(a);
      own.push(a);
    }
    // On a call the microphone and the call's sound arrive apart, so each line can be marked "you" or "others".
    if (own.length === 2) {
      const buf = new Float32Array(1024);
      const rms = (a: AnalyserNode) => { a.getFloatTimeDomainData(buf); let t = 0; for (const v of buf) t += v * v; return Math.sqrt(t / buf.length); };
      this.sampler = window.setInterval(() => {
        if (this.paused) return;
        const i = Math.round(this.elapsed() * 10);
        this.micLv[i] = rms(own[0]);
        this.callLv[i] = rms(own[1]);
      }, 100);
    }
    this.mixed = dest.stream;
    this.mime = pickMime();

    this.full = new MediaRecorder(this.mixed, { mimeType: this.mime || undefined, audioBitsPerSecond: 48_000 });
    this.full.ondataavailable = (e) => { if (e.data.size) this.fullChunks.push(e.data); };
    this.full.start(10_000);
    this.runStart = performance.now();
    this.startPiece();
    this.timer = window.setInterval(() => { if (!this.paused && this.elapsed() - this.pieceStart >= PIECE_SECONDS) this.cutPiece(); }, 1000);
  }

  private startPiece() {
    const rec = new MediaRecorder(this.mixed, { mimeType: this.mime || undefined, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    const offset = this.pieceStart;
    let endAt = NaN;
    this.endPiece = (at) => { endAt = at; };
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const duration = (Number.isNaN(endAt) ? this.elapsed() : endAt) - offset;
      const audio = new Blob(chunks, { type: rec.mimeType || this.mime || "audio/webm" });
      if (duration > 1 && audio.size > 1000) this.onPiece({ audio, offset, duration });
    };
    rec.start();
    if (this.paused) rec.pause();
    this.piece = rec;
  }

  /** Close the current piece and begin the next one straight away. */
  private cutPiece() {
    const old = this.piece;
    this.endPiece?.(this.elapsed());
    this.pieceStart = this.elapsed();
    this.startPiece();
    old?.stop();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.activeMs += performance.now() - this.runStart;
    this.runStart = 0;
    this.piece?.pause();
    this.full?.pause();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.runStart = performance.now();
    this.piece?.resume();
    this.full?.resume();
  }

  /** Ends the recording; resolves with the whole meeting as one file once the last piece is handed over. */
  stop(): Promise<Blob> {
    this.stopping ??= new Promise<void>((resolve) => {
      clearInterval(this.timer);
      clearInterval(this.sampler);
      if (this.paused) this.resume();
      const ends = [this.piece, this.full].filter((r): r is MediaRecorder => !!r && r.state !== "inactive")
        .map((r) => new Promise<void>((done) => r.addEventListener("stop", () => setTimeout(done, 0), { once: true })));
      // Freeze the clock so the last piece's length is right.
      this.activeMs += this.runStart ? performance.now() - this.runStart : 0;
      this.runStart = 0;
      this.endPiece?.(this.elapsed());
      if (this.piece && this.piece.state !== "inactive") this.piece.stop();
      if (this.full && this.full.state !== "inactive") this.full.stop();
      Promise.all(ends).then(() => {
        this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
        this.ctx?.close().catch(() => {});
        resolve();
      });
    });
    return this.stopping.then(() => new Blob(this.fullChunks, { type: this.mime || "audio/webm" }));
  }

  /** Who was louder between start and end (seconds): the microphone ("you") or the call ("others"). */
  whoSpoke(start: number, end: number): "you" | "others" | undefined {
    if (!this.micLv.length) return undefined;
    let mic = 0, call = 0;
    for (let i = Math.floor(start * 10); i <= Math.ceil(end * 10); i++) { mic += this.micLv[i] ?? 0; call += this.callLv[i] ?? 0; }
    if (mic + call < 1e-4) return undefined;
    return mic > call ? "you" : "others";
  }

  /** 0..1 loudness right now, for the level meter. */
  level() {
    if (!this.analyser) return 0;
    const d = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(d);
    let peak = 0;
    for (const v of d) peak = Math.max(peak, Math.abs(v - 128));
    return Math.min(1, peak / 64);
  }
}

/** An uploaded recording (audio or video) as small MP3 pieces, made on this device. */
export async function* filePieces(file: File, onDuration: (d: number) => void): AsyncGenerator<Piece> {
  await ensureEncoders();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track) throw new Error("This file has no sound that this browser can read.");
  const duration = await input.computeDuration();
  onDuration(duration);
  const size = 600; // 10 minutes of 32 kbps MP3 ≈ 2.4 MB
  for (let start = 0; start < duration - 0.5; start += size) {
    const end = Math.min(duration, start + size);
    const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
    const conv = await Conversion.init({
      input, output, showWarnings: false,
      video: { discard: true },
      audio: { numberOfChannels: 1, sampleRate: 16000, codec: "mp3", bitrate: 32_000 },
      trim: { start, end },
    });
    if (!conv.isValid) throw new Error("Couldn't read the sound from this file.");
    await conv.execute();
    yield { audio: new Blob([output.target.buffer!], { type: "audio/mpeg" }), offset: start, duration: end - start };
  }
}

/** Sends one piece to be written out; retries when the service is busy. */
export async function transcribePiece(p: Piece): Promise<MeetingLine[]> {
  for (let attempt = 0; ; attempt++) {
    const form = new FormData();
    form.append("audio", p.audio, "piece");
    form.append("offset", String(p.offset));
    form.append("duration", String(Math.min(900, p.duration)));
    const res = await fetch("/api/meetings/transcribe", { method: "POST", body: form }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (res?.ok) return data.lines as MeetingLine[];
    if (attempt >= 3 || (res && res.status < 500 && res.status !== 429)) throw new Error(data?.error ?? "Couldn't write out part of the meeting.");
    await new Promise((r) => setTimeout(r, 10_000 * (attempt + 1)));
  }
}
