import "server-only";

/** Minimal Gemini API client (free tier, no card). Needs GEMINI_API_KEY; model overridable with GEMINI_MODEL. */
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

/** files: inline attachments (images, PDFs, audio) sent as base64. */
export type Turn = { role: "user" | "model"; text: string; files?: { mimeType: string; data: string }[] };

export async function geminiGenerate(opts: {
  system: string;
  turns: Turn[];
  json?: { schema: object };
  temperature?: number;
  /** Skip the model's slow "thinking" step: right for quick chat replies. */
  fast?: boolean;
}): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Zaza isn't switched on yet: the free AI key hasn't been added.");
  const build = (fast: boolean) => JSON.stringify({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.turns.map((t) => ({
      role: t.role,
      parts: [...(t.files ?? []).map((f) => ({ inline_data: { mime_type: f.mimeType, data: f.data } })), { text: t.text || "(see attachment)" }],
    })),
    generationConfig: {
      temperature: opts.temperature ?? 0.6,
      ...(opts.json ? { responseMimeType: "application/json", responseSchema: opts.json.schema } : {}),
      ...(fast ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });
  let fast = !!opts.fast;
  // Free-tier models are sometimes overloaded (503): retry briefly, then fall back to the lighter model.
  const models = [process.env.GEMINI_MODEL ?? "gemini-flash-latest", "gemini-flash-lite-latest"];
  let res: Response | null = null;
  outer: for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: build(fast),
      });
      // If a model doesn't accept the no-thinking setting, retry once without it.
      if (res.status === 400 && fast) {
        const msg = await res.clone().text();
        if (/thinking/i.test(msg)) { fast = false; attempt--; continue; }
      }
      if (res.ok || ![500, 503].includes(res.status)) break outer;
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  res = res!;
  if (!res.ok) {
    if (res.status === 503 || res.status === 500) {
      console.error("[gemini] overloaded", res.status);
      throw new Error("Zaza's AI service is very busy right now. Please try again in a minute.");
    }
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
