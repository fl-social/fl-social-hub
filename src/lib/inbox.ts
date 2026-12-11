import "server-only";
import { db, newId, nowIso } from "./db";
import { geminiConfigured, geminiGenerate } from "./gemini";
import { safeJson } from "./safe-json";
import { INBOX_CATEGORIES, SENTIMENTS, type InboxMessage } from "./types";

/** The newest Inbox items (older ones stay stored but aren't loaded, to save daily database reads). */
export const INBOX_WINDOW = 400;
export async function listInbox() {
  const all = await (await db()).query<InboxMessage>("inbox", { newest: { field: "receivedAt", limit: INBOX_WINDOW } });
  return all.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export async function getInboxMessage(id: string) {
  return (await db()).get<InboxMessage>("inbox", id);
}

export async function saveInboxMessage(m: InboxMessage) {
  await (await db()).put("inbox", m.id, m);
}

export async function getInboxSettings() {
  return (await (await db()).get<{ autoGroup?: boolean }>("settings", "inbox")) ?? {};
}

/**
 * Sort messages into request types and moods with Zaza (free Gemini tier); batches of up to 40.
 * A batch that fails or comes back unreadable is skipped (those messages stay unsorted for next time);
 * the rest carry on.
 */
export async function classifyMessages(msgs: InboxMessage[]) {
  if (!geminiConfigured() || !msgs.length) return 0;
  let done = 0;
  for (let i = 0; i < msgs.length; i += 40) {
    const batch = msgs.slice(i, i + 40);
    let raw: string;
    try {
      raw = await geminiGenerate({
        system:
          "You sort social media comments and direct messages sent to First Love Church. For each message decide its category and sentiment. " +
          `Categories: ${INBOX_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ")}. Sentiments: ${SENTIMENTS.map((s) => s.id).join(", ")} ("negative" = upset, hurting or unhappy, so it needs care). ` +
          "Someone sharing grief or illness and asking for prayer is 'prayer' with sentiment 'negative'. Return one result per input id.",
        turns: [{ role: "user", text: JSON.stringify(batch.map((m) => ({ id: m.id, kind: m.kind, on: m.postTitle, text: m.text.slice(0, 1200) }))) }],
        json: {
          schema: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                category: { type: "STRING", enum: INBOX_CATEGORIES.map((c) => c.id) },
                sentiment: { type: "STRING", enum: SENTIMENTS.map((s) => s.id) },
              },
              required: ["id", "category", "sentiment"],
            },
          },
        },
        temperature: 0.1,
      });
    } catch (e) {
      console.error("[inbox] sorting a batch failed", e);
      // Out of allowance or overloaded: the next batches would fail the same way.
      if (/allowance|busy/i.test((e as Error).message)) break;
      continue;
    }
    const results = safeJson<{ id: string; category: InboxMessage["category"]; sentiment: InboxMessage["sentiment"] }[]>(raw);
    if (!Array.isArray(results)) { console.error("[inbox] unreadable sorting reply, batch skipped"); continue; }
    const byId = new Map(batch.map((m) => [m.id, m]));
    for (const r of results) {
      const m = r && byId.get(r.id);
      if (!m) continue;
      // Re-read so a change made meanwhile (read, flagged, replied) isn't overwritten.
      const fresh = (await getInboxMessage(m.id)) ?? m;
      await saveInboxMessage({ ...fresh, category: r.category, sentiment: r.sentiment });
      done++;
    }
  }
  return done;
}

/** Example conversations so the inbox can be tried before the channels are connected. Local development only. */
export const SAMPLE_INBOX: Omit<InboxMessage, "id" | "read" | "flagged" | "receivedAt" | "sample">[] = [
  { platform: "instagram", kind: "comment", author: { name: "Sample: Ama K.", handle: "@sample_ama" }, text: "This message blessed me so much. I got the job I was praying for! Thank you Jesus 🙌", postTitle: "Sunday service recap" },
  { platform: "facebook", kind: "message", author: { name: "Sample: Kwesi B." }, text: "Please pray for my mum, she's in hospital for surgery on Thursday.", },
  { platform: "youtube", kind: "comment", author: { name: "Sample: GraceLives" }, text: "What time does the Christmas convention start on the 24th, and is there parking?", postTitle: "Christmas Convention promo" },
  { platform: "instagram", kind: "message", author: { name: "Sample: Efua M.", handle: "@sample_efua" }, text: "The livestream kept buffering the whole service yesterday, very frustrating.", },
  { platform: "telegram", kind: "message", author: { name: "Sample: Daniel O." }, text: "Hi, our company would like to sponsor the youth outreach. Who can I talk to?", },
  { platform: "facebook", kind: "comment", author: { name: "Sample: Promo Deals 4U" }, text: "Earn $500 a day from home!! DM me now", postTitle: "Midweek service" },
  { platform: "youtube", kind: "comment", author: { name: "Sample: Nana Yaa" }, text: "Could you upload the full sermon notes somewhere? Would love to study them again.", postTitle: "Sunday service recap" },
];

export function sampleMessages(groupId?: string): InboxMessage[] {
  const now = Date.now();
  return SAMPLE_INBOX.map((m, i) => ({
    ...m,
    id: newId(),
    groupId,
    receivedAt: new Date(now - (i * 47 + 5) * 60_000).toISOString(),
    read: i > 4,
    flagged: false,
    sample: true,
  }));
}

export const touch = nowIso;
