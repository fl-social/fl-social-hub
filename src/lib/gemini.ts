import "server-only";
import { db, nowIso, quotaDay } from "./db";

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
/**
 * Models that recently ran out of free quota are skipped until this time. Kept in memory and in the
 * "geminiRest" setting, so every server instance knows (like Gladia's rest in gladia.ts).
 */
const restingUntil = new Map<string, number>();
const REST_KEY = "geminiRest";
type Rest = Record<string, string>;

async function loadResting() {
  const saved = await (await db()).get<Rest>("settings", REST_KEY).catch(() => null);
  for (const [model, until] of Object.entries(saved ?? {})) {
    const t = Date.parse(until);
    if (Number.isFinite(t) && t > (restingUntil.get(model) ?? 0)) restingUntil.set(model, t);
  }
}
async function restModel(model: string, ms: number) {
  const until = Date.now() + ms;
  restingUntil.set(model, until);
  try {
    const store = await db();
    const saved = (await store.get<Rest>("settings", REST_KEY)) ?? {};
    // Drop entries that have already passed, so the record stays small.
    const keep = Object.fromEntries(Object.entries(saved).filter(([, u]) => Date.parse(u) > Date.now()));
    await store.put("settings", REST_KEY, { ...keep, [model]: new Date(until).toISOString() });
  } catch (e) {
    console.error("[gemini] couldn't save the rest state", e);
  }
}

// ---------- Counting AI use ----------

const usageKey = (d = new Date()) => `ai-usage-${quotaDay(d)}`;
const fieldFor = (provider: string, model: string) => `${provider}_${model}`.replace(/[^A-Za-z0-9_]/g, "_");

/**
 * Counts one call to an AI model in today's record (`ai-usage-YYYY-MM-DD`, the free-quota day in Pacific
 * time, when Google's allowance resets). Never throws.
 */
export function countAiCall(provider: "gemini" | "groq", model: string) {
  void db()
    .then((store) => store.increment("settings", usageKey(), { total: 1, [`${provider}_total`]: 1, [fieldFor(provider, model)]: 1 }))
    .catch((e) => console.warn("[ai] usage count failed", e));
}

export type AiUsage = { day: string; total: number; gemini: number; groq: number; models: Record<string, number> };

/** Today's AI calls, by provider and model (for the usage meter). */
export async function aiUsageToday(d = new Date()): Promise<AiUsage> {
  const rec = (await (await db()).get<Record<string, number>>("settings", usageKey(d)).catch(() => null)) ?? {};
  const models = Object.fromEntries(Object.entries(rec).filter(([k, v]) => typeof v === "number" && !/^(total|gemini_total|groq_total)$/.test(k)));
  return { day: quotaDay(d), total: rec.total ?? 0, gemini: rec.gemini_total ?? 0, groq: rec.groq_total ?? 0, models };
}

/** Per-person daily AI requests (AI_DAILY_LIMIT_PER_MEMBER overrides). Generous: it only stops runaways. */
export const aiDailyLimit = () => Number(process.env.AI_DAILY_LIMIT_PER_MEMBER) || 150;

/**
 * Counts one AI request for this person and says whether they're still within today's share.
 * Returns null when it's fine, or a friendly message to show instead. Call it once per request,
 * before the AI work starts.
 */
export async function checkAiAllowance(memberId: string, cost = 1): Promise<string | null> {
  try {
    const store = await db();
    const key = `ai-member-${quotaDay()}-${memberId}`;
    const cur = await store.get<{ calls?: number }>("settings", key);
    const limit = aiDailyLimit();
    if ((cur?.calls ?? 0) + cost > limit) {
      return `You've reached today's limit of ${limit} AI requests. It resets overnight, so please try again tomorrow (an admin can raise the limit if it's urgent).`;
    }
    if (!cur) await store.create("settings", key, { at: nowIso(), memberId, calls: 0 });
    await store.increment("settings", key, { calls: cost });
    return null;
  } catch (e) {
    // Counting must never stop the work itself.
    console.error("[ai-allowance]", e);
    return null;
  }
}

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
  /** An overall end time (ms since epoch) for the whole job, fallbacks included. */
  deadline?: number;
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
    countAiCall("gemini", model);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: build(thinking),
      signal: AbortSignal.timeout(Math.max(1_000, Math.min(opts.timeoutMs ?? CALL_TIMEOUT_MS, opts.deadline ? opts.deadline - Date.now() : Infinity))),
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
  await loadResting();
  const usable = models.filter((m) => (restingUntil.get(m) ?? 0) < Date.now());
  for (const model of usable.length ? usable : models) {
    if (opts.deadline && opts.deadline - Date.now() < 10_000 && last) break;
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
        await restModel(model, /per ?day|PerDay/i.test(e.detail) ? 30 * 60_000 : 60_000);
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
