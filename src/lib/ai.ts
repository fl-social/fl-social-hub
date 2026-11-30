import "server-only";
import { PLAN_PLATFORMS as PLATFORMS } from "./platforms";

/**
 * Turns meeting minutes into suggested plan items using Google's Gemini API (free tier, no card).
 * Needs GEMINI_API_KEY. The model can be overridden with GEMINI_MODEL.
 */
export const aiConfigured = () => !!process.env.GEMINI_API_KEY;

export interface SuggestedItem {
  title: string;
  notes?: string;
  platforms: string[];
  publishDate?: string;
  dueDate?: string;
  assigneeHint?: string;
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "Short name of the piece of content, e.g. 'Convention promo video'" },
          notes: { type: "STRING", description: "Brief: key message, people, scripture, format, anything decided" },
          platforms: { type: "ARRAY", items: { type: "STRING", enum: PLATFORMS.map((p) => p.id) } },
          publishDate: { type: "STRING", description: "YYYY-MM-DD when it should go out, if known" },
          dueDate: { type: "STRING", description: "YYYY-MM-DD when it must be ready, if mentioned" },
          assigneeHint: { type: "STRING", description: "Name or email of who is responsible, as written in the minutes" },
        },
        required: ["title", "platforms"],
      },
    },
  },
  required: ["items"],
};

export async function suggestPlanFromMinutes(input: { text?: string; pdfBase64?: string }, context: { today: string; campaign?: string }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("The AI key isn't set up yet.");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";

  const instructions = `You help a church media team turn meeting minutes into a content plan.
Today is ${context.today}.${context.campaign ? ` The plan is for the campaign/event "${context.campaign}".` : ""}
From the minutes, list every piece of social media content the team agreed to produce or publish
(announcements, promo videos, reels, countdowns, recaps, testimonies, live streams, quotes, etc.).
Resolve relative dates ("next Sunday", "two days before the event") into real YYYY-MM-DD dates using today's date.
Only use these platform ids: ${PLATFORMS.map((p) => p.id).join(", ")}. If no platform is mentioned, choose the sensible ones.
Do not invent content that the minutes do not support. If nothing relevant is found, return an empty list.`;

  const parts: object[] = [{ text: instructions }];
  if (input.pdfBase64) parts.push({ inline_data: { mime_type: "application/pdf", data: input.pdfBase64 } });
  if (input.text) parts.push({ text: `MEETING MINUTES:\n"""\n${input.text.slice(0, 60_000)}\n"""` });

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.2 },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    if (res.status === 429) throw new Error("The free AI quota is used up for now. Please try again in a minute.");
    throw new Error(`The AI service returned an error (${res.status}). ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  let parsed: { items?: SuggestedItem[] };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The AI reply couldn't be read. Please try again.");
  }
  const valid = new Set(PLATFORMS.map((p) => p.id));
  const isDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  return (parsed.items ?? []).slice(0, 100).map((i) => ({
    title: String(i.title ?? "").slice(0, 200),
    notes: i.notes ? String(i.notes).slice(0, 5000) : undefined,
    platforms: (i.platforms ?? []).filter((p) => valid.has(p)),
    publishDate: isDate(i.publishDate),
    dueDate: isDate(i.dueDate),
    assigneeHint: i.assigneeHint ? String(i.assigneeHint).slice(0, 120) : undefined,
  })).filter((i) => i.title);
}
