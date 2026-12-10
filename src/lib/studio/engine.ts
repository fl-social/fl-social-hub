/**
 * Browser-only video engine for the Studio, built on Mediabunny + WebCodecs: the computer's own
 * hardware decodes and encodes, so nothing is uploaded to be processed and there's no server cost.
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, Conversion,
  Input, Mp3OutputFormat, Mp4OutputFormat, Output, UrlSource, VideoSample, VideoSampleSource, canEncodeAudio, canEncodeVideo,
} from "mediabunny";
import { drawOverlays, loadLogo, cropRect, outputSize } from "./draw";
import type { Project } from "./types";
import { outputLength } from "./types";

export type Source = {
  input: Input;
  name: string;
  /** For the <video> preview. */
  url: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  /** Stable key for caching the transcript. */
  key: string;
  /** Set when the video came from the Media library. */
  mediaId?: string;
  dispose: () => void;
};

export function studioSupported() {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoDecoder" in window && "AudioEncoder" in window;
}

async function describe(input: Input) {
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error("That file doesn't have a video track.");
  if (!(await video.canDecode())) throw new Error("This browser can't read that video's format. Try Chrome, or export it as an MP4 (H.264) first.");
  const audio = await input.getPrimaryAudioTrack();
  return { duration: await input.computeDuration(), width: video.displayWidth, height: video.displayHeight, hasAudio: !!audio && (await audio.canDecode()) };
}

export async function openFile(file: File): Promise<Source> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const info = await describe(input);
  const url = URL.createObjectURL(file);
  return { input, name: file.name, url, ...info, key: `file:${file.name}:${file.size}`, dispose: () => { URL.revokeObjectURL(url); input.dispose(); } };
}

export async function openLibrary(item: { id: string; name: string }): Promise<Source> {
  const url = `/api/media/${item.id}/file`;
  const input = new Input({ source: new UrlSource(url, { parallelism: 2 }), formats: ALL_FORMATS });
  const info = await describe(input);
  return { input, name: item.name, url, ...info, key: `media:${item.id}`, mediaId: item.id, dispose: () => input.dispose() };
}

let encodersReady: Promise<void> | null = null;
/** Falls back to built-in (WebAssembly) AAC/MP3 encoders where the browser has none. */
function ensureEncoders() {
  encodersReady ??= (async () => {
    if (!(await canEncodeAudio("aac"))) (await import("@mediabunny/aac-encoder")).registerAacEncoder();
    if (!(await canEncodeAudio("mp3"))) (await import("@mediabunny/mp3-encoder")).registerMp3Encoder();
  })();
  return encodersReady;
}

/** A small mono MP3 of part of the soundtrack, for transcription. */
export async function audioChunk(src: Source, start: number, end: number): Promise<Blob> {
  await ensureEncoders();
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const conv = await Conversion.init({
    input: src.input, output, tracks: "primary", showWarnings: false,
    video: { discard: true },
    audio: { numberOfChannels: 1, sampleRate: 16000, codec: "mp3", bitrate: 32_000 },
    trim: { start, end },
  });
  if (!conv.isValid) throw new Error("Couldn't read the sound from this video.");
  await conv.execute();
  return new Blob([output.target.buffer!], { type: "audio/mpeg" });
}

/** Music resampled to match the output, looped to cover the whole video. */
async function prepareMusic(file: File, sampleRate: number, channels: number, seconds: number) {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  await ctx.close();
  const frames = Math.ceil(seconds * sampleRate) + sampleRate;
  const off = new OfflineAudioContext(channels, frames, sampleRate);
  const node = off.createBufferSource();
  node.buffer = decoded;
  node.loop = true;
  node.connect(off.destination);
  node.start();
  const buf = await off.startRendering();
  return Array.from({ length: channels }, (_, c) => buf.getChannelData(c));
}

export type RenderProgress = { done: number; stage: string };

const FPS = 30;
const SR = 48_000;

/** Makes the finished MP4 (H.264 + AAC, fast-start) from a project. */
export async function render(src: Source, p: Project, onProgress: (r: RenderProgress) => void, signal?: AbortSignal): Promise<File> {
  await ensureEncoders();
  if (p.logo) await loadLogo();
  const { width: W, height: H } = outputSize(p.aspect, p.quality, src.width, src.height);
  if (!(await canEncodeVideo("avc", { width: W, height: H }))) throw new Error("This browser can't make MP4 video. Please use Chrome, Edge or Safari.");

  const total = outputLength(p);
  const segs = [...p.segments].filter((s) => s.end - s.start > 0.05).sort((a, b) => a.start - b.start);
  const videoTrack = (await src.input.getPrimaryVideoTrack())!;
  const audioTrack = src.hasAudio ? await src.input.getPrimaryAudioTrack() : null;
  const r = cropRect(p, src.width, src.height, W, H);
  const left = Math.max(0, Math.floor(r.left)), top = Math.max(0, Math.floor(r.top));
  const crop = { left, top, width: Math.min(src.width - left, Math.round(r.width)), height: Math.min(src.height - top, Math.round(r.height)) };

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const vOut = new VideoSampleSource({ codec: "avc", bitrate: p.quality === "1080" ? 8_000_000 : 4_000_000, keyFrameInterval: 2, sizeChangeBehavior: "cover" });
  output.addVideoTrack(vOut, { frameRate: FPS });
  const wantAudio = (audioTrack && p.originalVolume > 0) || p.music;
  const aOut = wantAudio ? new AudioSampleSource({ codec: "aac", bitrate: 160_000, transform: { numberOfChannels: 2, sampleRate: SR } }) : null;
  if (aOut) output.addAudioTrack(aOut);
  await output.start();

  const music = p.music ? await prepareMusic(p.music.file, SR, 2, total) : null;
  let vDone = 0, aDone = 0;
  const report = () => onProgress({ done: Math.min(1, (vDone * 0.85 + (aOut ? aDone : vDone) * 0.15) / Math.max(total, 0.01)), stage: "Making your video" });
  const check = () => { if (signal?.aborted) throw new DOMException("Cancelled", "AbortError"); };

  const frame = new OffscreenCanvas(W, H);
  const fctx = frame.getContext("2d")!;

  const doVideo = async () => {
    const sink = new CanvasSink(videoTrack, { width: W, height: H, fit: "fill", crop, poolSize: 2 });
    let offset = 0;
    let slot = 0; // index of the next output frame
    for (const seg of segs) {
      const len = seg.end - seg.start;
      for await (const c of sink.canvases(seg.start, seg.end)) {
        check();
        const outEnd = offset + Math.min(len, c.timestamp + c.duration - seg.start);
        if (slot / FPS >= outEnd) continue;
        fctx.drawImage(c.canvas, 0, 0, W, H);
        drawOverlays(fctx, p, Math.max(seg.start, c.timestamp), W, H);
        while (slot / FPS < outEnd && slot / FPS < offset + len) {
          const s = new VideoSample(frame, { timestamp: slot / FPS, duration: 1 / FPS });
          await vOut.add(s);
          s.close();
          slot++;
        }
        vDone = slot / FPS;
        report();
      }
      offset += len;
      // Hold the last picture if the source ran out a little early.
      while (slot / FPS < offset - 1e-6) {
        const s = new VideoSample(frame, { timestamp: slot / FPS, duration: 1 / FPS });
        await vOut.add(s);
        s.close();
        slot++;
      }
    }
    vOut.close();
  };

  /** Music (and fades) mixed into planar float audio that starts at output time `at`. */
  const mix = (planes: Float32Array[], frames: number, sampleRate: number, at: number, segLeft: number, segRight: number) => {
    const fade = Math.round(sampleRate * 0.012);
    for (let c = 0; c < planes.length; c++) {
      const d = planes[c];
      const m = music?.[c % music.length];
      const mStart = Math.round(at * SR);
      for (let i = 0; i < frames; i++) {
        let v = d[i] * p.originalVolume;
        // Tiny fades where parts are joined, so cuts don't click.
        const fromL = segLeft + i, fromR = segRight - i;
        if (fromL < fade) v *= fromL / fade;
        if (fromR < fade) v *= Math.max(0, fromR) / fade;
        if (m) v += (m[mStart + Math.round((i * SR) / sampleRate)] ?? 0) * p.music!.volume;
        d[i] = v;
      }
    }
  };

  const doAudio = async () => {
    if (!aOut) return;
    let offset = 0;
    if (audioTrack && p.originalVolume > 0) {
      const sink = new AudioSampleSink(audioTrack);
      for (const seg of segs) {
        const len = seg.end - seg.start;
        for await (const s of sink.samples(seg.start, seg.end)) {
          check();
          const sr = s.sampleRate, ch = s.numberOfChannels;
          const from = Math.max(0, Math.round((seg.start - s.timestamp) * sr));
          const to = Math.min(s.numberOfFrames, Math.round((seg.end - s.timestamp) * sr));
          if (to <= from) { s.close(); continue; }
          const frames = to - from;
          const data = new Float32Array(frames * ch);
          const planes = Array.from({ length: ch }, (_, c) => data.subarray(c * frames, (c + 1) * frames));
          planes.forEach((pl, c) => s.copyTo(pl, { planeIndex: c, format: "f32-planar", frameOffset: from, frameCount: frames }));
          const at = offset + (s.timestamp + from / sr - seg.start);
          const segLeft = Math.round((s.timestamp + from / sr - seg.start) * sr);
          mix(planes, frames, sr, at, segLeft, Math.round(len * sr) - segLeft);
          s.close();
          const out = new AudioSample({ data, format: "f32-planar", numberOfChannels: ch, sampleRate: sr, timestamp: at });
          await aOut.add(out);
          out.close();
          aDone = at + frames / sr;
        }
        offset += len;
      }
    } else if (music) {
      // No usable sound in the video: the music alone.
      const block = 4096;
      for (let i = 0; i < total * SR; i += block) {
        check();
        const frames = Math.min(block, Math.ceil(total * SR) - i);
        const data = new Float32Array(frames * 2);
        for (let c = 0; c < 2; c++) data.set(music[c].subarray(i, i + frames).map((v) => v * p.music!.volume), c * frames);
        const out = new AudioSample({ data, format: "f32-planar", numberOfChannels: 2, sampleRate: SR, timestamp: i / SR });
        await aOut.add(out);
        out.close();
        aDone = (i + frames) / SR;
      }
    }
    aOut.close();
  };

  try {
    await Promise.all([doVideo(), doAudio()]);
    onProgress({ done: 1, stage: "Finishing" });
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  const base = src.name.replace(/\.[^.]+$/, "");
  return new File([output.target.buffer!], `${base} (edited ${p.aspect.replace(":", "x")}).mp4`, { type: "video/mp4" });
}
