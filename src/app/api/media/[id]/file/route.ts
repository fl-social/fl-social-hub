import { NextResponse, type NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import { currentMember } from "@/lib/session";
import { getMedia } from "@/lib/data";
import { driveFileStream, driveThumbnail, protectFileHeaders } from "@/lib/drive";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const m = await currentMember();
  if (!m) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const item = await getMedia((await params).id);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const thumb = req.nextUrl.searchParams.get("thumb") === "1";

  if (item.storage === "local") {
    const p = path.join(process.cwd(), ".data", "uploads", item.id);
    if (!fs.existsSync(p)) return NextResponse.json({ error: "Missing file" }, { status: 404 });
    return new NextResponse(fs.readFileSync(p), {
      headers: protectFileHeaders(new Headers({ "Content-Type": item.mimeType, "Cache-Control": "private, max-age=3600" }), item.mimeType, item.name),
    });
  }

  try {
    const upstream = thumb ? await driveThumbnail(item.driveFileId!) : await driveFileStream(item.driveFileId!, req.headers.get("range"));
    if (!upstream || !upstream.ok) return NextResponse.json({ error: "Preview unavailable" }, { status: 404 });
    const headers = new Headers();
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    // A thumbnail belongs to one Drive file, and this media id always points at the same file, so it never changes.
    headers.set("Cache-Control", thumb && upstream.status === 200 ? "private, max-age=31536000, immutable" : "private, max-age=3600");
    // Thumbnails are always pictures Drive made; the file itself is served as its stored type.
    if (thumb) protectFileHeaders(headers, headers.get("content-type") ?? "image/jpeg");
    else {
      headers.set("Content-Type", item.mimeType);
      protectFileHeaders(headers, item.mimeType, item.name);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
