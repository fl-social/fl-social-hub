import { NextResponse, type NextRequest } from "next/server";

// Lightweight gate: no session cookie -> login page. Real permission checks happen server-side per page/action.
export function middleware(req: NextRequest) {
  const hasSession =
    req.cookies.has("authjs.session-token") || req.cookies.has("__Secure-authjs.session-token");
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/auth|api/cron|api/telegram/webhook|api/meta/webhook|api/publish|api/m/|data-deletion|_next|favicon.ico|icon.png|apple-icon.png|logo|manifest.webmanifest|sw.js|offline.html|icons/).*)"],
};
