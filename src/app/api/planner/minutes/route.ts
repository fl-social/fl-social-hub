import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { aiConfigured, suggestPlanFromMinutes } from "@/lib/ai";
import { getCampaign } from "@/lib/data";
import { checkAiAllowance } from "@/lib/gemini";

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // stays under Vercel's request size limit

/** Reads meeting minutes (pasted text, .txt/.md, .docx or .pdf) and returns suggested plan items for review. */
export async function POST(req: NextRequest) {
  const me = await currentMember();
  if (!can.plan(me)) return NextResponse.json({ error: "You don't have permission to plan content." }, { status: 403 });
  if (!aiConfigured()) return NextResponse.json({ error: "The free AI key hasn't been set up yet. An admin can add it." }, { status: 409 });

  const form = await req.formData();
  const pasted = String(form.get("text") ?? "").trim();
  const file = form.get("file");
  const campaignId = String(form.get("campaignId") ?? "");
  const today = String(form.get("today") ?? new Date().toISOString().slice(0, 10)).slice(0, 10);

  let text = pasted;
  let pdfBase64: string | undefined;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "That file is over 4 MB. Paste the text instead, or export a smaller PDF." }, { status: 413 });
    const buf = Buffer.from(await file.arrayBuffer());
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf") || file.type === "application/pdf") {
      pdfBase64 = buf.toString("base64");
    } else if (name.endsWith(".docx")) {
      const mammoth = await import("mammoth");
      text = [(await mammoth.extractRawText({ buffer: buf })).value, pasted].filter(Boolean).join("\n\n");
    } else if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) {
      text = [buf.toString("utf8"), pasted].filter(Boolean).join("\n\n");
    } else {
      return NextResponse.json({ error: "Please upload a .docx, .pdf or .txt file, or paste the text." }, { status: 415 });
    }
  }
  if (!text && !pdfBase64) return NextResponse.json({ error: "Upload the minutes or paste them in first." }, { status: 400 });

  const limited = await checkAiAllowance(me!.id);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  try {
    const campaign = campaignId ? await getCampaign(campaignId) : null;
    const items = await suggestPlanFromMinutes({ text, pdfBase64 }, { today, campaign: campaign?.name });
    return NextResponse.json({ items });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
