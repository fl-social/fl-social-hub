/**
 * Reads JSON written by an AI model. Models sometimes wrap it in ``` fences or add a sentence around it,
 * so those are stripped first. Returns null (never throws) when it still can't be read.
 */
export function safeJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  let text = String(raw).trim();
  const fenced = text.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced) text = fenced[1].trim();
  try {
    return JSON.parse(text) as T;
  } catch {
    // Fall back to the outermost {...} or [...] in the text.
    const starts = [text.indexOf("{"), text.indexOf("[")].filter((i) => i >= 0);
    if (!starts.length) return null;
    const start = Math.min(...starts);
    const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
    if (end <= start) return null;
    try {
      return JSON.parse(text.slice(start, end + 1)) as T;
    } catch {
      return null;
    }
  }
}

/** Like safeJson, but throws a friendly error when the reply can't be read. */
export function parseAiJson<T>(raw: string | null | undefined, message = "The AI's reply couldn't be read. Please try again."): T {
  const v = safeJson<T>(raw);
  if (v === null) throw new Error(message);
  return v;
}
