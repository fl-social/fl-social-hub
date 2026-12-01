import "server-only";
import { groupScope } from "./groups";
import { listConnections } from "./connections";
import { listChannelData, type ChannelPost } from "./channel-sync";
import { listInbox } from "./inbox";
import type { Member } from "./types";

/** One card in "Highlight of the week". */
export interface Highlight {
  kind: "top-post" | "top-video" | "comment" | "testimony" | "throwback" | "rising" | "milestone" | "conversation";
  emoji: string;
  label: string;
  headline: string;
  text?: string;
  quote?: { text: string; author: string };
  image?: string;
  platform?: string;
  account?: string;
  date?: string;
  stats: { label: string; value: string }[];
  href?: string;
  external?: boolean;
  cta?: string;
  /** Background gradient for the card. */
  tone: string;
}

const DAY = 86_400_000;
const fmt = (n: number) => (n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : n >= 10_000 ? `${Math.round(n / 100) / 10}k` : n.toLocaleString("en-GB"));
const score = (p: ChannelPost) => p.likes + p.comments + p.shares;
const firstLine = (s: string) => s.split("\n")[0].trim().slice(0, 120) || "A post without a caption";
const NAMES: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", pinterest: "Pinterest", telegram: "Telegram" };
const pick = <T,>(xs: T[], seed: number) => xs[Math.abs(seed) % xs.length];

/**
 * Everything worth celebrating from the last week (and a bit before), for the profile groups in view.
 * The order rotates by day, so Home shows something new each morning.
 */
export async function buildHighlights(me: Member, trend: { id: string; engagement?: number; wasEngagement?: number }[] = []): Promise<{ items: Highlight[]; start: number }> {
  const scope = await groupScope(me);
  const visible = new Set(scope.groups.filter((g) => scope.active === "all" || g.id === scope.active).map((g) => g.id));
  const conns = (await listConnections()).filter((c) => c.groups.some((g) => visible.has(g)));
  const data = await listChannelData();
  const now = Date.now();
  const daySeed = Math.floor(now / DAY);

  const posts = data.posts.flatMap((doc) => {
    const c = conns.find((x) => x.id === doc.conn);
    return c ? doc.posts.map((p) => ({ ...p, platform: c.platform, account: c.name })) : [];
  });
  const thisWeek = posts.filter((p) => now - Date.parse(p.date) < 7 * DAY);
  const items: Highlight[] = [];

  // 🏆 Best post this week
  const top = [...thisWeek].sort((a, b) => score(b) - score(a))[0];
  if (top && score(top) > 0) {
    items.push({
      kind: "top-post", emoji: "🏆", label: "Post of the week", tone: "from-[#ffd84d] via-[#ff9a5a] to-[#ff5c8a]",
      headline: pick(["This one stole the show", "The crowd favourite", "Everyone was talking about this", "Top of the charts this week"], daySeed),
      text: firstLine(top.caption), image: top.image, platform: top.platform, account: top.account, date: top.date,
      stats: [
        { label: "likes", value: fmt(top.likes) }, { label: "comments", value: fmt(top.comments) },
        ...(top.shares ? [{ label: "shares", value: fmt(top.shares) }] : []), ...(top.views ? [{ label: "views", value: fmt(top.views) }] : []),
      ],
      href: top.permalink, external: true, cta: `See it on ${NAMES[top.platform] ?? top.platform}`,
    });
  }

  // 🎬 Most watched video (when it isn't the same post)
  const watched = [...thisWeek].filter((p) => p.views).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
  if (watched && watched.id !== top?.id && (watched.views ?? 0) > 0) {
    items.push({
      kind: "top-video", emoji: "🎬", label: "Most watched", tone: "from-[#6c63ff] via-[#8f6bff] to-[#c79bf2]",
      headline: `${fmt(watched.views!)} views and counting`,
      text: firstLine(watched.caption), image: watched.image, platform: watched.platform, account: watched.account, date: watched.date,
      stats: [{ label: "views", value: fmt(watched.views!) }, { label: "likes", value: fmt(watched.likes) }, { label: "comments", value: fmt(watched.comments) }],
      href: watched.permalink, external: true, cta: "Watch it",
    });
  }

  // 💬 / 🙏 From the Inbox: a warm comment or a testimony (never someone who's hurting, never spam)
  const inbox = (await listInbox()).filter((m) => scope.inScope(m) && !m.sample && now - Date.parse(m.receivedAt) < 7 * DAY);
  const good = inbox.filter((m) => m.category !== "spam" && m.sentiment !== "negative" && m.text.length >= 25 && m.text.length <= 400 && !/https?:\/\//.test(m.text));
  const testimonies = good.filter((m) => m.category === "testimony");
  const warm = (testimonies.length ? testimonies : good.filter((m) => m.kind === "comment" && (m.sentiment === "positive" || /thank|bless|amen|love|grateful|praise|testif/i.test(m.text))))
    .sort((a, b) => b.text.length - a.text.length).slice(0, 8);
  if (warm.length) {
    const m = pick(warm, daySeed);
    const isTestimony = m.category === "testimony";
    items.push({
      kind: isTestimony ? "testimony" : "comment", emoji: isTestimony ? "🙏" : "💬", label: isTestimony ? "Testimony of the week" : "Comment of the week",
      tone: isTestimony ? "from-[#22c39a] via-[#5ad1b5] to-[#ddf24c]" : "from-[#c79bf2] via-[#e6a1e0] to-[#ffb4a2]",
      headline: isTestimony ? "God is moving" : pick(["This made our day", "Words that warm the heart", "From our community", "Someone was blessed"], daySeed),
      quote: { text: m.text, author: m.author.name }, platform: m.platform, date: m.receivedAt,
      text: m.postTitle ? `On “${m.postTitle}”` : undefined, stats: [],
      href: `/inbox?open=${m.id}`, cta: "Open in the Inbox",
    });
  }

  // 📨 Conversation count: how many people reached out
  if (inbox.length >= 5) {
    const msgs = inbox.filter((m) => m.kind === "message").length;
    const prayer = inbox.filter((m) => m.category === "prayer").length;
    items.push({
      kind: "conversation", emoji: "📨", label: "Your community spoke", tone: "from-[#4fb3ff] via-[#6c8cff] to-[#6c63ff]",
      headline: `${fmt(inbox.length)} people reached out this week`,
      text: `${fmt(inbox.length - msgs)} comments and ${fmt(msgs)} messages${prayer ? `, including ${prayer} prayer request${prayer === 1 ? "" : "s"}` : ""}. Every one is a person to answer.`,
      stats: [{ label: "unread", value: fmt(inbox.filter((m) => !m.read).length) }, { label: "flagged", value: fmt(inbox.filter((m) => m.flagged).length) }],
      href: "/inbox", cta: "Go to the Inbox",
    });
  }

  // 📈 Rising platform: the biggest jump in engagement vs last week
  // Uses the same weekly figures as the numbers strip on Home, so the page never disagrees with itself.
  const nowP: Record<string, number> = {}, wasP: Record<string, number> = {};
  for (const t of trend) if (t.engagement !== undefined && t.wasEngagement !== undefined) { nowP[t.id] = t.engagement; wasP[t.id] = t.wasEngagement; }
  const rising = Object.keys(nowP).filter((k) => wasP[k] > 50).map((k) => ({ k, growth: (nowP[k] - wasP[k]) / wasP[k] })).sort((a, b) => b.growth - a.growth)[0];
  if (rising && rising.growth > 0.15) {
    items.push({
      kind: "rising", emoji: "📈", label: "On the rise", tone: "from-[#ddf24c] via-[#a8e063] to-[#22c39a]",
      headline: `${NAMES[rising.k] ?? rising.k} is up ${Math.round(rising.growth * 100)}%`,
      text: `Likes, comments and shares on ${NAMES[rising.k] ?? rising.k} jumped from ${fmt(wasP[rising.k])} last week to ${fmt(nowP[rising.k])} this week. Whatever you're doing there, keep doing it.`,
      platform: rising.k, stats: [{ label: "this week", value: fmt(nowP[rising.k]) }, { label: "last week", value: fmt(wasP[rising.k]) }],
      href: `/analytics?range=7d&platform=${rising.k}`, cta: "See the numbers",
    });
  }

  // ⏪ Throwback: the standout post from 3–8 weeks ago
  const old = posts.filter((p) => { const a = now - Date.parse(p.date); return a >= 21 * DAY && a < 60 * DAY; }).sort((a, b) => score(b) - score(a)).slice(0, 5);
  if (old.length) {
    const t = pick(old, daySeed);
    const weeks = Math.round((now - Date.parse(t.date)) / (7 * DAY));
    items.push({
      kind: "throwback", emoji: "⏪", label: "Throwback", tone: "from-[#ff7a59] via-[#ff9f80] to-[#ffd6a5]",
      headline: `Remember this? ${weeks} weeks ago`,
      text: firstLine(t.caption), image: t.image, platform: t.platform, account: t.account, date: t.date,
      stats: [{ label: "likes", value: fmt(t.likes) }, { label: "comments", value: fmt(t.comments) }, ...(t.views ? [{ label: "views", value: fmt(t.views) }] : [])],
      href: t.permalink, external: true, cta: "Relive it",
    });
  }

  // ✨ Milestone: everyone who follows across the connected accounts
  const latest = new Map<string, number>();
  for (const d of [...data.days].sort((a, b) => a.date.localeCompare(b.date))) if (d.followers !== undefined && conns.some((c) => c.id === d.conn)) latest.set(d.conn, d.followers);
  const followers = [...latest.values()].reduce((a, b) => a + b, 0);
  if (followers > 0) {
    const biggest = [...latest.entries()].sort((a, b) => b[1] - a[1])[0];
    const biggestName = conns.find((c) => c.id === biggest?.[0]);
    items.push({
      kind: "milestone", emoji: "✨", label: "The family", tone: "from-[#1e1b2e] via-[#3b3363] to-[#6c63ff]",
      headline: `${fmt(followers)} people follow along`,
      text: `That's everyone following First Love across ${latest.size} connected account${latest.size === 1 ? "" : "s"}${biggestName ? `, with ${biggestName.name} on ${NAMES[biggestName.platform] ?? biggestName.platform} leading at ${fmt(biggest[1])}` : ""}. Every post reaches a crowd bigger than a stadium.`,
      stats: [...latest.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => ({ label: conns.find((c) => c.id === id)?.name ?? "", value: fmt(n) })),
      href: "/analytics", cta: "See all channels",
    });
  }

  return { items, start: items.length ? daySeed % items.length : 0 };
}
