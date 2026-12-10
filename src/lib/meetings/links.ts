/** Reads a pasted Google Meet, Zoom or Teams link and gives the address to open it in the browser. */
export type CallLink = { service: "Google Meet" | "Zoom" | "Microsoft Teams"; url: string };

export function parseCallLink(raw: string): CallLink | null {
  const text = raw.trim();
  if (!text) return null;
  // A bare Meet code, e.g. "abc-defg-hij".
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(text)) return { service: "Google Meet", url: `https://meet.google.com/${text.toLowerCase()}` };

  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();

  if (host === "meet.google.com") {
    const code = u.pathname.split("/").filter(Boolean)[0];
    if (!code) return null;
    return { service: "Google Meet", url: `https://meet.google.com/${code}${u.search}` };
  }

  if (host === "zoom.us" || host.endsWith(".zoom.us")) {
    // Meeting links (/j/123…) go straight to Zoom's web client, so the call opens in Chrome, not the Zoom app.
    const id = u.pathname.match(/^\/(?:j|w|wc\/join)\/(\d{9,12})/)?.[1] ?? u.pathname.match(/^\/wc\/(\d{9,12})/)?.[1];
    if (id) {
      const q = new URLSearchParams();
      const pwd = u.searchParams.get("pwd");
      if (pwd) q.set("pwd", pwd);
      return { service: "Zoom", url: `https://app.zoom.us/wc/${id}/join${q.size ? `?${q}` : ""}` };
    }
    // Personal and webinar links: Zoom's own page offers "Join from your browser".
    return { service: "Zoom", url: `https://${host}${u.pathname}${u.search}` };
  }

  if (host === "teams.microsoft.com" || host === "teams.live.com") return { service: "Microsoft Teams", url: u.toString() };
  return null;
}

/** Opens the call in a window on the right half of the screen, leaving Tables visible on the left. */
export function openCallWindow(url: string): Window | null {
  const w = Math.round(screen.availWidth / 2), h = screen.availHeight;
  const left = Math.round(((screen as Screen & { availLeft?: number }).availLeft ?? 0) + screen.availWidth - w);
  const top = (screen as Screen & { availTop?: number }).availTop ?? 0;
  return window.open(url, "tables-call", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
}
