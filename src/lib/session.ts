import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { findMember } from "./data";
import type { Member } from "./types";

/** Current signed-in team member (re-read from the database so role changes apply immediately). */
export async function currentMember(): Promise<Member | null> {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  return findMember(email);
}

export async function requireMember(): Promise<Member> {
  const m = await currentMember();
  if (!m) redirect("/login");
  return m;
}

export async function requireCan(check: (m: Member) => boolean): Promise<Member> {
  const m = await requireMember();
  if (!check(m)) redirect("/?denied=1");
  return m;
}
