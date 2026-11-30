import type { Member } from "./types";

type Named = Pick<Member, "email"> & Partial<Pick<Member, "name" | "firstName" | "lastName" | "nickname">>;

/** Full name as the member entered it, else the Google name, else the email. */
export function fullName(m: Named) {
  const own = [m.firstName, m.lastName].filter(Boolean).join(" ").trim();
  if (own) return own;
  if (m.name && !m.name.includes("@")) return m.name;
  return m.email;
}

/** What to call someone around the app: nickname first, then their name. */
export function displayName(m: Named) {
  return m.nickname?.trim() || fullName(m);
}

/** Short friendly form for greetings and tight spots. */
export function shortName(m: Named) {
  return m.nickname?.trim() || m.firstName?.trim() || (m.name && !m.name.includes("@") ? m.name.split(" ")[0] : m.email.split("@")[0]);
}

export function initialsOf(m: Named) {
  return displayName(m).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");
}

export function avatarSrc(m: Partial<Pick<Member, "photo" | "image">>) {
  return m.photo || m.image || undefined;
}
