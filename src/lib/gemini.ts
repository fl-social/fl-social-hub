import "server-only";

/** Minimal Gemini API client (free tier, no card). Needs GEMINI_API_KEY; model overridable with GEMINI_MODEL. */
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

export type Turn = { role: "user" | "model"; text: string };

export async function geminiGenerate(opts: {
  system: string;
  turns: Turn[];
  json?: { schema: object };
  temperature?: number;
}): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Zaza isn't switched on yet: the free AI key hasn't been added.");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: opts.turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
      generationConfig: {
        temperature: opts.temperature ?? 0.6,
        ...(opts.json ? { responseMimeType: "application/json", responseSchema: opts.json.schema } : {}),
      },
    }),
  });
  if (!res.ok) {
    // Log Google's explanation (it never contains the key) so problems can be diagnosed from the logs.
    console.error("[gemini] request failed", res.status, (await res.text()).slice(0, 800));
    if (res.status === 429) throw new Error("Zaza's free daily allowance is used up for now. Try again in a little while.");
    throw new Error(`The AI service returned an error (${res.status}).`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("Zaza didn't have an answer that time. Try rephrasing?");
  return text;
}
