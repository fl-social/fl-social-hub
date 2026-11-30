import { NextResponse } from "next/server";
import { currentMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { appUrl } from "@/lib/drive";
import { sendMail } from "@/lib/mailer";

/** Sends a test notification email to the admin who clicks the button. */
export async function POST() {
  const m = await currentMember();
  if (!can.manageSettings(m)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const ok = await sendMail(
    m!.email,
    "Test notification from FL Social Hub",
    "If you can read this, notification emails are working.\nTeammates will get emails like this for approvals, assignments and reminders, based on their own settings.",
    "/me",
  );
  return NextResponse.redirect(`${appUrl()}/settings?mailer=${encodeURIComponent(ok ? "test-sent" : "error: the test email couldn't be sent. Try reconnecting the email sender.")}`, 303);
}
