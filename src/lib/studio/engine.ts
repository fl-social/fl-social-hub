/**
 * Browser-only video engine for the Studio, built on Mediabunny + WebCodecs: the computer's own
 * hardware decodes and encodes, so nothing is uploaded to be processed and there's no server cost.
 */
import {
  AudioSample, AudioSampleSink, AudioSampleSource, BufferTarget, CanvasSink, Conversion,
  Mp3OutputFormat, Mp4OutputFormat, Output, VideoSample, VideoSampleSource, canEncodeAudio, canEncodeVideo,
} from "mediabunny";
import { cropRect, drawOverlays, fadeAmount, loadLogo, outputSize } from "./draw";
import type { Asset } from "./assets";
import { clipLength, clipStarts, projectLength, type Project } from "./types";

let encodersReady: Promise<void> | null = null;
/** Falls back to built-in (WebAssembly) AAC/MP3 encoders where the browser has none. */
export function ensureEncoders() {
  encodersReady ??= (async () => {
    if (!(await canEncodeAudio("aac"))) (await import("@mediabunny/aac-encoder")).registerAacEncoder();
    if (!(await canEncodeAudio("mp3"))) (await import("@mediabunny/mp3-encoder")).registerMp3Encoder();
  })();
  return encodersReady;
}

/** A small mono MP3 of part of a video's soundtrack, for transcription. */
export async function audioChunk(asset: Asset, start: number, end: number): Promise<Blob> {
  if (!asset.input) throw new Error("Photos have no sound.");
  await ensureEncoders();
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const conv = await Conversion.init({
    input: asset.input, output, tracks: "primary", showWarnings: false,
    video: { discard: true },
    audio: { numberOfChannels: 1, sampleRate: 16000, codec: "mp3", bitrate: 32_000 },
    trim: { start, end },
  });
  if (!conv.isValid) throw new Error("Couldn't read the sound from this video.");
  await conv.execute();
  return new Blob([output.target.buffer!], { type: "audio/mpeg" });
}

export type RenderProgress = { done: number; stage: string };

const FPS = 30;
const SR = 48_000;

/** The whole soundtrack as 48 kHz stereo: each clip's sound at its volume, music underneath, fades. */
async function mixAudio(p: Project, assets: Map<string, Asset>, total: number, check: () => void) {
  const frames = Math.ceil(total * SR);
  const L = new Float32Array(frames), R = new Float32Array(frames);
  const starts = clipStarts(p);
  let any = false;

  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i], a = assets.get(c.assetId);
    if (!a?.input || !a.hasAudio || c.volume <= 0) continue;
    const track = await a.input.getPrimaryAudioTrack();
    if (!track) continue;
    // Collect the clip's samples at their own rate, then let the browser resample to 48 kHz stereo.
    const sink = new AudioSampleSink(track);
    const chunks: { data: Float32Array[]; at: number }[] = [];
    let rate = 0, ch = 0;
    for await (const s of sink.samples(c.in, c.out)) {
      check();
      rate = s.sampleRate; ch = s.numberOfChannels;
      const from = Math.max(0, Math.round((c.in - s.timestamp) * rate));
      const to = Math.min(s.numberOfFrames, Math.round((c.out - s.timestamp) * rate));
      if (to > from) {
        const n = to - from;
        const data = Array.from({ length: ch }, (_, k) => { const d = new Float32Array(n); s.copyTo(d, { planeIndex: k, format: "f32-planar", frameOffset: from, frameCount: n }); return d; });
        chunks.push({ data, at: s.timestamp + from / rate - c.in });
      }
      s.close();
    }
    if (!chunks.length || !rate) continue;
    const len = clipLength(c);
    const buf = new AudioBuffer({ numberOfChannels: ch, length: Math.max(1, Math.ceil(len * rate)), sampleRate: rate });
    for (const k of chunks) {
      const off = Math.round(k.at * rate);
      k.data.forEach((d, j) => buf.copyToChannel(d.subarray(0, Math.max(0, buf.length - off)) as Float32Array<ArrayBuffer>, j, Math.max(0, off)));
    }
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(len * SR)), SR);
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    node.start();
    const out = await ctx.startRendering();
    const o = Math.round(starts[i] * SR), l = out.getChannelData(0), r = out.getChannelData(1);
    const fade = Math.round(SR * 0.012); // tiny fades so joins don't click
    for (let j = 0; j < l.length && o + j < frames; j++) {
      const g = c.volume * Math.min(1, j / fade, (l.length - j) / fade);
      L[o + j] += l[j] * g;
      R[o + j] += r[j] * g;
    }
    any = true;
  }

  if (p.music) {
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(await p.music.file.arrayBuffer()).catch(() => { throw new Error("Couldn't read the music file. Try an MP3."); });
    await ctx.close();
    const off = new OfflineAudioContext(2, frames || 1, SR);
    const node = off.createBufferSource();
    node.buffer = decoded;
    node.loop = true;
    node.connect(off.destination);
    node.start();
    const m = await off.startRendering();
    const ml = m.getChannelData(0), mr = m.getChannelData(1), v = p.music.volume, tail = SR * 1.5;
    for (let j = 0; j < frames; j++) {
      const g = v * Math.min(1, (frames - j) / tail); // music fades out over the last 1.5 s
      L[j] += ml[j] * g;
      R[j] += mr[j] * g;
    }
    any = true;
  }

  if (p.transition === "fade" && p.clips.length > 1) {
    for (let j = 0; j < frames; j++) {
      const k = 1 - fadeAmount(p, starts, j / SR, total);
      if (k < 1) { L[j] *= k; R[j] *= k; }
    }
  }
  return any ? [L, R] : null;
}

/** Makes the finished MP4 (H.264 + AAC, fast-start) from a project. */
export async function render(p: Project, assets: Map<string, Asset>, onProgress: (r: RenderProgress) => void, signal?: AbortSignal, name = "Tables video"): Promise<File> {
  await ensureEncoders();
  if (p.logo) await loadLogo();
  const clips = p.clips.filter((c) => clipLength(c) > 0.05 && assets.has(c.assetId));
  if (!clips.length) throw new Error("Add a video or photo first.");
  const first = assets.get(clips[0].assetId)!;
  const { width: W, height: H } = outputSize(p.aspect, p.quality, first.width, first.height);
  if (!(await canEncodeVideo("avc", { width: W, height: H }))) throw new Error("This browser can't make MP4 video. Please use Chrome, Edge or Safari.");
  const proj = { ...p, clips };
  const total = projectLength(proj);
  const starts = clipStarts(proj);
  const check = () => { if (signal?.aborted) throw new DOMException("Cancelled", "AbortError"); };

  onProgress({ done: 0, stage: "Mixing the sound" });
  const audio = await mixAudio(proj, assets, total, check);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const vOut = new VideoSampleSource({ codec: "avc", bitrate: p.quality === "1080" ? 8_000_000 : 4_000_000, keyFrameInterval: 2, sizeChangeBehavior: "cover" });
  output.addVideoTrack(vOut, { frameRate: FPS });
  const aOut = audio ? new AudioSampleSource({ codec: "aac", bitrate: 160_000 }) : null;
  if (aOut) output.addAudioTrack(aOut);
  await output.start();

  // `base` holds the clip's own picture; `frame` is that plus fades and overlays (which follow
  // output time, so they're redrawn for every frame).
  const base = new OffscreenCanvas(W, H);
  const bctx = base.getContext("2d")!;
  const frame = new OffscreenCanvas(W, H);
  const ctx = frame.getContext("2d")!;
  const composed = (t: number) => {
    ctx.drawImage(base, 0, 0);
    const fade = fadeAmount(proj, starts, t, total);
    if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, W, H); }
    drawOverlays(ctx, proj, t, W, H);
    return frame;
  };
  let slot = 0; // index of the next output frame

  const emitUntil = async (end: number) => {
    while (slot / FPS < end - 1e-6) {
      const t = slot / FPS;
      const s = new VideoSample(composed(t), { timestamp: t, duration: 1 / FPS });
      await vOut.add(s);
      s.close();
      slot++;
      onProgress({ done: Math.min(0.99, t / total), stage: "Making your video" });
    }
  };
  const doVideo = async () => {
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i], a = assets.get(c.assetId)!;
      const at = starts[i], len = clipLength(c);
      const r = cropRect(c, a.width, a.height, W, H);
      bctx.fillStyle = "#000";
      bctx.fillRect(0, 0, W, H);
      if (a.kind === "image" && a.image) {
        bctx.drawImage(a.image, r.left, r.top, r.width, r.height, 0, 0, W, H);
        check();
        await emitUntil(at + len);
        continue;
      }
      const track = await a.input!.getPrimaryVideoTrack();
      const left = Math.max(0, Math.floor(r.left)), top = Math.max(0, Math.floor(r.top));
      const crop = { left, top, width: Math.max(2, Math.min(a.width - left, Math.round(r.width))), height: Math.max(2, Math.min(a.height - top, Math.round(r.height))) };
      const sink = new CanvasSink(track!, { width: W, height: H, fit: "fill", crop, poolSize: 2 });
      for await (const f of sink.canvases(c.in, c.out)) {
        check();
        const frameEnd = at + Math.min(len, f.timestamp + f.duration - c.in);
        if (slot / FPS >= frameEnd) continue;
        bctx.drawImage(f.canvas, 0, 0, W, H);
        await emitUntil(Math.min(frameEnd, at + len));
      }
      await emitUntil(at + len); // hold the last picture if the source ran out a little early
    }
    vOut.close();
  };

  const doAudio = async () => {
    if (!aOut || !audio) return;
    const block = 8192, n = audio[0].length;
    for (let j = 0; j < n; j += block) {
      check();
      const m = Math.min(block, n - j);
      const data = new Float32Array(m * 2);
      data.set(audio[0].subarray(j, j + m), 0);
      data.set(audio[1].subarray(j, j + m), m);
      const s = new AudioSample({ data, format: "f32-planar", numberOfChannels: 2, sampleRate: SR, timestamp: j / SR });
      await aOut.add(s);
      s.close();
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
  const safe = name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, " ").trim() || "Tables video";
  return new File([output.target.buffer!], `${safe} (${p.aspect === "original" ? "edit" : p.aspect.replace(":", "x")}).mp4`, { type: "video/mp4" });
}
