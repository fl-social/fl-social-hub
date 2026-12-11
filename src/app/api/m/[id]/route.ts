import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { getMedia } from "@/lib/data";
import { driveFileStream, protectFileHeaders } from "@/lib/drive";
import { checkPublicMedia } from "@/lib/public-media";

// No maxDuration here: the platform default (300s) gives Meta time to fetch large videos.

/** Serves a media file through a signed, expiring link (for Instagram/Facebook to fetch). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  const f = q.get("f");
  if (!checkPublicMedia(id, q.get("e"), q.get("s"), f)) return NextResponse.json({ error: "Link expired" }, { status: 403 });
  const item = await getMedia(id);
  if (!item?.driveFileId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Images that aren't JPEG yet (PNG, WebP, GIF…) become a high-quality JPEG; transparency is filled white.
  if (f === "jpg" && item.mimeType.startsWith("image/") && !/jpe?g$/i.test(item.mimeType)) {
    const upstream = await driveFileStream(item.driveFileId);
    if (!upstream.ok) return NextResponse.json({ error: "Unavailable" }, { status: 502 });
    const jpeg = await sharp(Buffer.from(await upstream.arrayBuffer()), { animated: false })
      .rotate()
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true })
      .toBuffer();
    return new NextResponse(new Uint8Array(jpeg), { headers: protectFileHeaders(new Headers({ "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "private, max-age=600" }), "image/jpeg") });
  }

  const upstream = await driveFileStream(item.driveFileId, req.headers.get("range"));
  if (!upstream.ok) return NextResponse.json({ error: "Unavailable" }, { status: 502 });
  const headers = new Headers({ "Cache-Control": "private, max-age=600", "Content-Type": item.mimeType });
  for (const h of ["content-length", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  protectFileHeaders(headers, item.mimeType, item.name);
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
