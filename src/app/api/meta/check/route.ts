import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { checkMetaConnections } from "@/lib/meta";

/** Admin-only health check of every Meta connection. Reads only; never posts. */
export async function GET() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  return NextResponse.json(await checkMetaConnections());
}
