/** Browser-only helpers to turn files and recordings into small base64 payloads for Zaza. */

export type OutgoingFile = { name: string; mimeType: string; data: string; kind: "image" | "audio" | "file"; preview?: string; size: number };

const b64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Shrink photos so several fit within the upload limit; other files are sent as they are. */
export async function prepareFile(file: File): Promise<OutgoingFile> {
  if (file.type.startsWith("image/") && !/gif|svg/.test(file.type)) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const url = c.toDataURL("image/jpeg", 0.82);
      const data = url.split(",")[1];
      return { name: file.name, mimeType: "image/jpeg", data, kind: "image", preview: url, size: Math.round(data.length * 0.75) };
    } catch { /* fall through and send the original */ }
  }
  const name = file.name.toLowerCase();
  const mimeType =
    file.type ||
    (name.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : name.endsWith(".md") ? "text/markdown"
      : name.endsWith(".csv") ? "text/csv"
      : name.endsWith(".pdf") ? "application/pdf"
      : "text/plain");
  return { name: file.name, mimeType, data: b64(await file.arrayBuffer()), kind: file.type.startsWith("audio/") ? "audio" : "file", size: file.size };
}

/** Convert any recorded audio to 16 kHz mono WAV, which every AI audio model accepts. */
export async function toWav(blob: Blob): Promise<{ data: string; url: string; seconds: number }> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return { data: b64(buf), url: URL.createObjectURL(new Blob([buf], { type: "audio/wav" })), seconds: decoded.duration };
}
