import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/session";
import { geminiConfigured, geminiGenerate } from "@/lib/gemini";
import { teamSnapshot, ZAZA_SYSTEM } from "@/lib/zaza";

export const maxDuration = 60;

const Body = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(6000) })).min(1).max(30),
});

/** Chat with Zaza. She answers from a live, permission-scoped snapshot of the team's work. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!geminiConfigured()) return NextResponse.json({ error: "Zaza isn't switched on yet: an admin needs to add the free AI key." }, { status: 409 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid message." }, { status: 400 });

  try {
    const snapshot = await teamSnapshot(me);
    const turns = parsed.data.messages.slice(-20).map((m) => ({ role: m.role === "user" ? ("user" as const) : ("model" as const), text: m.content }));
    if (turns[0].role !== "user") turns.shift();
    const reply = await geminiGenerate({ system: ZAZA_SYSTEM(snapshot), turns });
    return NextResponse.json({ reply });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
