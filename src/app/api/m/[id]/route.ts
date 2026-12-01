import { NextResponse, type NextRequest } from "next/server";
import { getMedia } from "@/lib/data";
import { driveFileStream } from "@/lib/drive";
import { checkPublicMedia } from "@/lib/public-media";

/** Serves a media file through a signed, expiring link (for Instagram/Facebook to fetch). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  if (!checkPublicMedia(id, q.get("e"), q.get("s"))) return NextResponse.json({ error: "Link expired" }, { status: 403 });
  const item = await getMedia(id);
  if (!item?.driveFileId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const upstream = await driveFileStream(item.driveFileId, req.headers.get("range"));
  if (!upstream.ok) return NextResponse.json({ error: "Unavailable" }, { status: 502 });
  const headers = new Headers({ "Cache-Control": "private, max-age=600", "Content-Type": item.mimeType });
  for (const h of ["content-length", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
