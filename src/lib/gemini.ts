import "server-only";

/** Minimal Gemini API client (free tier, no card). Needs GEMINI_API_KEY; model overridable with GEMINI_MODEL. */
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

/** files: inline attachments (images, PDFs, audio) sent as base64. */
export type Turn = { role: "user" | "model"; text: string; files?: { mimeType: string; data: string }[] };

/**
 * Ways to switch off the model's slow "thinking" step. Different Gemini generations accept different
 * settings, so we try each and remember (per model, for this server instance) the first one accepted.
 */
const FAST_VARIANTS: (object | null)[] = [{ thinkingLevel: "minimal" }, { thinkingBudget: 0 }, null];
const fastChoice = new Map<string, number>();
/** Models that recently ran out of free quota are skipped until this time (per server instance). */
const restingUntil = new Map<string, number>();

/** Give up on a single call after this long, so a stuck request never hangs the chat. */
const CALL_TIMEOUT_MS = 25_000;

class GeminiError extends Error {
  constructor(public status: number, public detail: string) { super(`Gemini ${status}`); }
}

export async function geminiGenerate(opts: {
  system: string;
  turns: Turn[];
  json?: { schema: object };
  temperature?: number;
  /** Skip the model's slow "thinking" step: right for quick chat replies. */
  fast?: boolean;
  /**
   * Use the stronger model first (reports, minutes, long captions). By default the lighter
   * Flash-Lite model goes first: it's faster and has a much larger free daily allowance.
   */
  smart?: boolean;
  /** Per-call time limit (default 25 s). Longer for heavy jobs such as transcribing audio. */
  timeoutMs?: number;
}): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("The AI assistant isn't switched on yet: the free AI key hasn't been added.");
  const build = (thinking: object | null) => JSON.stringify({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.turns.map((t) => ({
      role: t.role,
      parts: [...(t.files ?? []).map((f) => ({ inline_data: { mime_type: f.mimeType, data: f.data } })), { text: t.text || "(see attachment)" }],
    })),
    generationConfig: {
      temperature: opts.temperature ?? 0.6,
      ...(opts.json ? { responseMimeType: "application/json", responseSchema: opts.json.schema } : {}),
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
  });

  const call = async (model: string, thinking: object | null) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: build(thinking),
      signal: AbortSignal.timeout(opts.timeoutMs ?? CALL_TIMEOUT_MS),
    });
    if (!res.ok) throw new GeminiError(res.status, (await res.text()).slice(0, 4000));
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  };

  /** One model: pick a no-thinking setting it accepts (when fast), retry briefly if it's overloaded. */
  const tryModel = async (model: string) => {
    let v = opts.fast ? fastChoice.get(model) ?? 0 : FAST_VARIANTS.length - 1;
    for (let attempt = 0; ; ) {
      try {
        const text = await call(model, FAST_VARIANTS[v]);
        if (opts.fast) fastChoice.set(model, v);
        return text;
      } catch (e) {
        // A setting this model doesn't understand: try the next way (finally, none).
        if (e instanceof GeminiError && e.status === 400 && v < FAST_VARIANTS.length - 1) { v++; continue; }
        if (e instanceof GeminiError && [500, 503].includes(e.status) && attempt < 1) {
          attempt++;
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        throw e;
      }
    }
  };

  // Free-tier models are sometimes overloaded or slow: fall back to the lighter model.
  const strong = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const light = process.env.GEMINI_LIGHT_MODEL ?? "gemini-flash-lite-latest";
  const models = opts.smart ? [strong, light] : [light, strong];
  let last: unknown;
  const usable = models.filter((m) => (restingUntil.get(m) ?? 0) < Date.now());
  for (const model of usable.length ? usable : models) {
    const t0 = Date.now();
    try {
      const text = await tryModel(model);
      console.log(`[gemini] ${model} ok in ${Date.now() - t0}ms${opts.fast ? ` (fast setting #${fastChoice.get(model)})` : ""}`);
      if (!text) throw new Error("The AI didn't have an answer that time. Try rephrasing?");
      return text;
    } catch (e) {
      last = e;
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      console.error(`[gemini] ${model} failed after ${Date.now() - t0}ms`, timedOut ? "timeout" : e instanceof GeminiError ? `${e.status} ${e.detail.slice(0, 600)}` : e);
      // Daily allowance gone: rest the model for a while. Per-minute limit: it frees up within a minute.
      if (e instanceof GeminiError && e.status === 429)
        restingUntil.set(model, Date.now() + (/per ?day|PerDay/i.test(e.detail) ? 30 * 60_000 : 60_000));
      // Only move on to the next model for capacity/time problems; a bad request will fail there too.
      if (!(timedOut || (e instanceof GeminiError && [429, 500, 503].includes(e.status)))) break;
    }
  }

  if (last instanceof GeminiError) {
    if (last.status === 503 || last.status === 500) throw new Error("The AI service is very busy right now. Please try again in a minute.");
    if (last.status === 429) throw new Error("The AI's free daily allowance is used up for now. Try again in a little while.");
    throw new Error(`The AI service returned an error (${last.status}).`);
  }
  if (last instanceof Error && (last.name === "TimeoutError" || last.name === "AbortError"))
    throw new Error("The AI took too long to answer. Please try again.");
  throw last instanceof Error ? last : new Error("The AI couldn't answer just now.");
}
