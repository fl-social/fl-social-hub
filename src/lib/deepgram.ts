import "server-only";

/**
 * Deepgram tells speakers apart in a meeting recording when Gladia (see gladia.ts) can't. Optional:
 * needs DEEPGRAM_API_KEY; its one-off sign-up credit covers many hours. The browser sends the
 * recording straight to Deepgram with a short-lived token from here, so the key never leaves the
 * server and large files skip the app's upload limit.
 */
export const deepgramConfigured = () => !!process.env.DEEPGRAM_API_KEY;

export async function deepgramToken(): Promise<string> {
  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 300 }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("[deepgram] grant", res.status, (await res.text()).slice(0, 300));
    throw new Error([400, 401, 403].includes(res.status) ? "The Deepgram key isn't accepted. An admin needs to check it." : "Deepgram didn't answer.");
  }
  return ((await res.json()) as { access_token: string }).access_token;
}
