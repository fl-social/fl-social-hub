"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listMembers, logActivity, putSetting } from "@/lib/data";
import { groupScope, newItemGroup } from "@/lib/groups";
import { classifyMessages, getInboxMessage, listInbox, sampleMessages, saveInboxMessage } from "@/lib/inbox";
import { notify } from "@/lib/notify";
import { displayName } from "@/lib/member-name";
import { platformById } from "@/lib/platforms";
import { INBOX_CATEGORIES, SENTIMENTS } from "@/lib/types";
import { nowIso } from "@/lib/db";
import { tg } from "@/lib/telegram";
import { replyToMeta, syncInbox } from "@/lib/inbox-sync";

async function visibleMessage(id: string) {
  const me = await requireMember();
  const m = await getInboxMessage(id);
  if (!m) throw new Error("That message no longer exists.");
  const scope = await groupScope(me);
  if (!scope.inScope(m)) throw new Error("You don't have access to that message.");
  return { me, m };
}

const done = () => revalidatePath("/inbox");

/** Sorting, flagging, assigning and syncing the inbox is for creators and above; viewers can read it. */
const NO_TRIAGE = "Viewers can read the inbox but can't change it. Ask an admin for creator access.";

export async function setReadAction(ids: string[], read: boolean): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: NO_TRIAGE };
  const scope = await groupScope(me);
  const all = await listInbox();
  const set = new Set(ids.slice(0, 500));
  await Promise.all(all.filter((m) => set.has(m.id) && scope.inScope(m) && m.read !== read).map((m) => saveInboxMessage({ ...m, read, readBy: read ? me.id : undefined })));
  done();
  return {};
}

export async function toggleFlagAction(id: string): Promise<{ error?: string }> {
  const { me, m } = await visibleMessage(id);
  if (!can.createPost(me)) return { error: NO_TRIAGE };
  await saveInboxMessage({ ...m, flagged: !m.flagged });
  done();
  return {};
}

export async function assignMessageAction(id: string, assignee: string | null) {
  const { me, m } = await visibleMessage(id);
  if (!can.createPost(me)) return { error: NO_TRIAGE };
  if (assignee) {
    const member = (await listMembers()).find((x) => x.id === assignee);
    if (!member) return { error: "That person isn't on the team." };
  }
  await saveInboxMessage({ ...m, assignee: assignee ?? undefined, assignedBy: assignee ? me.id : undefined });
  if (assignee && assignee !== m.assignee) {
    await notify("assigned", [assignee], {
      title: `Over to you: a ${m.kind} from ${m.author.name}`,
      body: `${displayName(me)} asked you to handle this ${platformById(m.platform)?.name ?? m.platform} ${m.kind}:\n\n"${m.text.slice(0, 300)}"`,
      link: `/inbox?open=${m.id}`,
    }, me.id);
    await logActivity(me.id, "assigned an inbox message", m.author.name);
  }
  done();
  return {};
}

const Labels = z.object({
  category: z.enum(INBOX_CATEGORIES.map((c) => c.id) as [string, ...string[]]).optional(),
  sentiment: z.enum(SENTIMENTS.map((s) => s.id) as [string, ...string[]]).optional(),
});

export async function relabelAction(id: string, labels: z.input<typeof Labels>): Promise<{ error?: string }> {
  const { me, m } = await visibleMessage(id);
  if (!can.createPost(me)) return { error: NO_TRIAGE };
  const p = Labels.parse(labels);
  await saveInboxMessage({ ...m, ...(p as Pick<typeof m, "category" | "sentiment">) });
  done();
  return {};
}

/** Turn automatic grouping on/off for the team; turning it on sorts anything not yet sorted. */
export async function setAutoGroupAction(on: boolean): Promise<{ error?: string; sorted?: number }> {
  const me = await requireMember();
  if (!can.approve(me)) return { error: "Only publishers and admins can change this." };
  await putSetting("inbox", { autoGroup: on });
  let sorted = 0;
  if (on) {
    try { sorted = await classifyMessages((await listInbox()).filter((m) => !m.category)); }
    catch (e) { done(); return { error: (e as Error).message }; }
  }
  done();
  return { sorted };
}

export async function sortNowAction(): Promise<{ error?: string; sorted?: number }> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: NO_TRIAGE };
  const scope = await groupScope(me);
  try {
    const sorted = await classifyMessages((await listInbox()).filter((m) => !m.category && scope.inScope(m)));
    done();
    return { sorted };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Load example messages to try the inbox. Refused outside local development. */
export async function loadSampleInboxAction() {
  const me = await requireMember();
  if (process.env.NODE_ENV === "production" || (process.env.DATA_BACKEND ?? "local") !== "local") return { error: "Sample messages are only available in local development." };
  const scope = await groupScope(me);
  await Promise.all(sampleMessages(newItemGroup(scope)).map(saveInboxMessage));
  done();
  return {};
}

/** Reply from the Inbox: Telegram (as the bot) or Facebook/Instagram (as the connected Page or account). */
export async function replyInboxAction(id: string, text: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!me.canReply) return { error: "Ask an admin for reply access." };
  const body = text.trim().slice(0, 2000);
  if (!body) return { error: "Write a reply first." };
  let m;
  try { m = (await visibleMessage(id)).m; } catch (e) { return { error: (e as Error).message }; }
  try {
    if (m.platform === "telegram" && m.source) {
      await tg("sendMessage", { chat_id: m.source.chatId, text: body, reply_parameters: { message_id: m.source.messageId, allow_sending_without_reply: true } });
    } else if (m.ref) {
      await replyToMeta(m, body);
    } else {
      return { error: "Replying to this message isn't available." };
    }
  } catch (e) {
    const msg = (e as Error).message;
    if (/blocked/i.test(msg)) return { error: "This person has blocked the account, so the reply can't be delivered." };
    if (/outside of allowed window|24.?hour|messaging window/i.test(msg)) return { error: "Meta only allows replies to a DM within 7 days of the person's last message. Reply in the app instead." };
    return { error: `${m.platform === "telegram" ? "Telegram" : m.platform === "youtube" ? "YouTube" : "Meta"} said: ${msg}` };
  }
  await saveInboxMessage({ ...m, read: true, readBy: m.readBy ?? me.id, replies: [...(m.replies ?? []), { by: me.id, text: body, at: nowIso() }] });
  await logActivity(me.id, `replied on ${m.platform} to`, m.author.name);
  revalidatePath("/inbox");
  return {};
}

/** "Check now": fetch new comments and messages from the connected accounts. */
export async function syncInboxAction(): Promise<{ error?: string; added?: number }> {
  if (!can.createPost(await requireMember())) return { error: NO_TRIAGE };
  try {
    const r = await syncInbox();
    revalidatePath("/inbox");
    return { added: r.added };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
