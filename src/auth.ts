import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { findMember, saveMember } from "@/lib/data";
import { nowIso } from "@/lib/db";

const devLogin = process.env.NODE_ENV === "development" && process.env.DEV_LOGIN === "true";

const providers: Provider[] = [];
if (process.env.AUTH_GOOGLE_ID) providers.push(Google);
if (devLogin) {
  // Local development only: sign in as any invited member without Google.
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Email" } },
      authorize: async (c) => {
        const email = String(c?.email ?? "").toLowerCase();
        const m = email ? await findMember(email) : null;
        return m ? { id: m.id, email: m.email, name: m.name } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    // Only invited team members may sign in.
    async signIn({ user, profile }) {
      const email = (profile?.email ?? user.email ?? "").toLowerCase();
      if (!email) return false;
      let m;
      try {
        m = await findMember(email);
      } catch (e) {
        console.error("[signIn] database lookup failed", e);
        return "/login?error=server";
      }
      if (!m) return "/login?error=not_invited";
      await saveMember({
        ...m,
        name: (profile?.name as string) ?? user.name ?? m.name,
        image: (profile?.picture as string) ?? user.image ?? m.image,
        lastSeenAt: nowIso(),
      });
      return true;
    },
  },
});

export const providerIds = [
  ...(process.env.AUTH_GOOGLE_ID ? ["google"] : []),
  ...(devLogin ? ["dev"] : []),
];
