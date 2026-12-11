import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { MemoryStore } from "./memory-store";

type Fn = Mock<(...args: unknown[]) => unknown>;
const h = vi.hoisted(() => ({ store: null as unknown as MemoryStore, send: null as unknown as Fn, notify: null as unknown as Fn }));

vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: async () => h.store }));
vi.mock("@/lib/telegram", () => ({
  telegramConfigured: () => true,
  channelFor: async () => ({ id: "chan", type: "channel" }),
  publishTelegram: (...a: unknown[]) => h.send(...a),
}));
vi.mock("@/lib/meta", () => ({
  metaConfigured: () => false,
  publishFacebook: vi.fn(),
  publishInstagram: vi.fn(),
  StillProcessing: class StillProcessing extends Error { constructor(public container: string) { super("processing"); } },
}));
vi.mock("@/lib/instagram-login", () => ({ igLoginConfigured: () => false }));
vi.mock("@/lib/tiktok", () => ({ tiktokConfigured: () => false, publishTikTok: vi.fn() }));
vi.mock("@/lib/youtube", () => ({ youtubeConfigured: () => false, publishYouTube: vi.fn() }));
vi.mock("@/lib/pinterest", () => ({ pinterestConfigured: () => false, publishPinterest: vi.fn() }));
vi.mock("@/lib/connections", () => ({ listConnections: async () => [] }));
vi.mock("@/lib/groups", () => ({ listGroups: async () => [{ id: "main", isDefault: true }] }));
vi.mock("@/lib/notify", () => ({ notify: (...a: unknown[]) => h.notify(...a) }));

import { publishDue, publishPost } from "@/lib/publisher";
import type { PlatformTarget, Post } from "@/lib/types";

const post = (target: Partial<PlatformTarget> = {}, extra: Partial<Post> = {}): Post => ({
  id: "p1", title: "Sunday service", caption: "Join us", mediaIds: [],
  targets: [{ platform: "telegram", ...target }],
  status: "approved", publishMode: "now", createdBy: "c@x.org", approvedBy: "a@x.org",
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...extra,
});
const stored = async () => (await h.store.get<Post>("posts", "p1"))!;
const target = async () => (await stored()).targets[0];
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

beforeEach(() => {
  h.store = new MemoryStore();
  h.send = vi.fn<(...args: unknown[]) => unknown>(async () => {
    await new Promise((r) => setTimeout(r, 20));
    return { url: "https://t.me/chan/1" };
  });
  h.notify = vi.fn<(...args: unknown[]) => unknown>(async () => undefined);
});

describe("publishPost", () => {
  it("sends a due post once and marks it published", async () => {
    await h.store.put("posts", "p1", post());
    expect(await publishPost("p1")).toBe(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    const t = await target();
    expect(t.state).toBe("posted");
    expect(t.postedUrl).toBe("https://t.me/chan/1");
    expect(t.sendingSince).toBeUndefined();
    expect((await stored()).status).toBe("published");
    expect(await publishPost("p1")).toBe(0);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("never double-sends when two runs start at once", async () => {
    await h.store.put("posts", "p1", post());
    const [a, b] = await Promise.all([publishPost("p1"), publishPost("p1")]);
    expect(a + b).toBe(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(await h.store.get("settings", "publish-p1-telegram")).not.toBeNull();
  });

  it("skips posts that aren't due", async () => {
    await h.store.put("posts", "p1", post({}, { publishMode: "schedule", scheduledAt: new Date(Date.now() + 3_600_000).toISOString() }));
    expect(await publishPost("p1")).toBe(0);
    await h.store.put("posts", "p1", post({}, { status: "pending_approval" }));
    expect(await publishPost("p1")).toBe(0);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("records a failed send and tells people", async () => {
    h.send = vi.fn<(...args: unknown[]) => unknown>(async () => { throw new Error("Bot was removed from the channel"); });
    await h.store.put("posts", "p1", post());
    expect(await publishPost("p1")).toBe(0);
    const t = await target();
    expect(t.state).toBe("failed");
    expect(t.error).toMatch(/Bot was removed/);
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(h.notify.mock.calls[0][1]).toEqual(["c@x.org", "a@x.org"]);
  });

  it("leaves a recent 'sending' alone", async () => {
    await h.store.put("posts", "p1", post({ state: "sending", sendingSince: minutesAgo(2) }));
    expect(await publishPost("p1")).toBe(0);
    expect((await target()).state).toBe("sending");
    expect(h.send).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("turns a 'sending' older than 10 minutes into failed, once", async () => {
    await h.store.put("posts", "p1", post({ state: "sending", sendingSince: minutesAgo(11) }));
    await publishPost("p1");
    const t = await target();
    expect(t.state).toBe("failed");
    expect(t.error).toMatch(/cut off/);
    expect(t.sendingSince).toBeUndefined();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.notify).toHaveBeenCalledTimes(1);
    await publishPost("p1"); // failed and not a retry: nothing more happens
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it("reports a claim that was never marked 'sending' after 10 minutes", async () => {
    await h.store.put("posts", "p1", post());
    await h.store.put("settings", "publish-p1-telegram", { at: minutesAgo(11) });
    await publishPost("p1");
    expect((await target()).state).toBe("failed");
    expect(h.send).not.toHaveBeenCalled();
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it("doesn't retry a failed target unless asked", async () => {
    await h.store.put("posts", "p1", post({ state: "failed", error: "x" }));
    expect(await publishPost("p1")).toBe(0);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("each 'Try again' gets its own claim key from the retry count", async () => {
    await h.store.put("posts", "p1", post({ state: "failed", error: "x" }));
    h.send = vi.fn<(...args: unknown[]) => unknown>(async () => { throw new Error("still broken"); });
    await publishPost("p1", { retry: true });
    expect(await h.store.get("settings", "publish-p1-telegram-r1")).not.toBeNull();
    expect((await target()).retries).toBe(1);
    expect((await target()).state).toBe("failed");

    h.send = vi.fn<(...args: unknown[]) => unknown>(async () => ({ url: "https://t.me/chan/2" }));
    expect(await publishPost("p1", { retry: true })).toBe(1);
    expect(await h.store.get("settings", "publish-p1-telegram-r2")).not.toBeNull();
    expect((await target()).retries).toBe(2);
    expect((await target()).state).toBe("posted");
  });

  it("two 'Try again' presses at once share one claim", async () => {
    await h.store.put("posts", "p1", post({ state: "failed", error: "x", retries: 2 }));
    await Promise.all([publishPost("p1", { retry: true }), publishPost("p1", { retry: true })]);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(await h.store.get("settings", "publish-p1-telegram-r3")).not.toBeNull();
  });
});

describe("publishDue", () => {
  it("publishes due posts and records the sweep", async () => {
    await h.store.put("posts", "p1", post());
    expect(await publishDue({ via: "scheduler" })).toBe(1);
    const sweep = await h.store.get<{ published: number; due: number; via: string; schedulerAt?: string }>("settings", "lastPublishSweep");
    expect(sweep).toMatchObject({ published: 1, due: 1, via: "scheduler" });
    expect(sweep?.schedulerAt).toBeTruthy();
  });
});
