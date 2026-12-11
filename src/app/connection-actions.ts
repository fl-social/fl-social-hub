"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { firstSync } from "@/lib/inbox-sync";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getSetting, logActivity, putSetting } from "@/lib/data";
import { nowIso } from "@/lib/db";
import { getGroup } from "@/lib/groups";
import { getConnection, listConnections, removeConnection, saveConnection, syncGroupAccounts, type Connection } from "@/lib/connections";
import { checkMetaConnections, type MetaAccount } from "@/lib/meta";
import { redirect } from "next/navigation";
import { openToken } from "@/lib/crypto-tokens";

type Pending = { group: string; accounts: MetaAccount[]; expires: number };

/** After Facebook sign-in: link the chosen Page and Instagram account to the group. */
export async function saveMetaPickAction(input: { facebook?: string; instagram?: string }): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.manageSettings(me)) return { error: "Admins only." };
  const stored = await getSetting<Pending>(`meta-pending-${me.id}`);
  if (!stored || stored.expires < Date.now() || !Array.isArray(stored.accounts)) return { error: "That sign-in has expired. Connect again." };
  // Page tokens are kept encrypted while the admin picks (older plain ones read as they are).
  let pending: Pending;
  try {
    pending = { ...stored, accounts: stored.accounts.map((a) => ({ ...a, token: openToken(a.token) })) };
  } catch {
    return { error: "That sign-in couldn't be read. Connect again." };
  }
  const groupId = pending.group;
  for (const platform of ["facebook", "instagram"] as const) {
    const chosen = input[platform];
    // Unlink whatever this group used before on this platform.
    for (const c of (await listConnections()).filter((c) => c.platform === platform && c.groups.includes(groupId) && c.externalId !== chosen)) {
      const groups = c.groups.filter((x) => x !== groupId);
      if (groups.length) await saveConnection({ ...c, groups });
      else await removeConnection(c.id);
    }
    if (!chosen) continue;
    const a = pending.accounts.find((x) => x.platform === platform && x.externalId === chosen);
    if (!a) return { error: "That account wasn't in the list Facebook returned." };
    const id = `${platform}:${a.externalId}`;
    const prev = await getConnection(id);
    const c: Connection = {
      id, platform, externalId: a.externalId, name: a.name, handle: a.handle, url: a.url, picture: a.picture, token: a.token, parentId: a.parentId,
      groups: [...new Set([...(prev?.groups ?? []), groupId])], connectedBy: me.id, connectedAt: nowIso(),
    };
    await saveConnection(c);
  }
  // Fresh tokens also refresh other groups using the same accounts.
  for (const a of pending.accounts) {
    const prev = await getConnection(`${a.platform}:${a.externalId}`);
    // An account first connected with Instagram Login switches to the Facebook route with this token.
    if (prev && prev.token !== a.token) await saveConnection({ ...prev, token: a.token, error: undefined, ...(prev.via === "instagram" ? { via: undefined, expiresAt: undefined, parentId: a.parentId } : {}) });
  }
  await putSetting(`meta-pending-${me.id}`, { expires: 0 });
  await syncGroupAccounts(groupId);
  await logActivity(me.id, "connected Facebook/Instagram for", (await getGroup(groupId))?.name);
  after(firstSync);
  revalidatePath("/", "layout");
  return {};
}

export async function disconnectAccountAction(groupId: string, platform: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.manageSettings(me)) return { error: "Admins only." };
  for (const c of (await listConnections()).filter((c) => c.platform === platform && c.groups.includes(groupId))) {
    const groups = c.groups.filter((x) => x !== groupId);
    if (groups.length) await saveConnection({ ...c, groups });
    else await removeConnection(c.id);
  }
  await syncGroupAccounts(groupId);
  await logActivity(me.id, `disconnected ${platform} for`, (await getGroup(groupId))?.name);
  revalidatePath("/", "layout");
  return {};
}

/** Settings: re-check every connected account (reads only). */
export async function checkConnectionsAction() {
  const me = await requireMember();
  if (!can.manageSettings(me)) throw new Error("Admins only.");
  const r = await checkMetaConnections();
  const bad = r.filter((x) => !x.ok).length;
  revalidatePath("/", "layout");
  redirect(`/settings?checked=${bad ? `${bad}-problem` : "ok"}#connections`);
}
