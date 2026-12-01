import type { Metadata } from "next";

export const metadata: Metadata = { title: "Data deletion · FL Social Hub" };

/** Public page Meta requires: how people can have their data removed. */
export default function DataDeletionPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-ink">
      <h1 className="font-display text-3xl font-extrabold">Data deletion</h1>
      <p className="mt-2 text-sm text-muted">FL Social Hub is First Love Church&apos;s internal tool for managing its own social media accounts.</p>

      <h2 className="mt-8 text-lg font-bold">What we keep</h2>
      <p className="mt-2 text-sm leading-relaxed">
        When you comment on, or send a message to, one of First Love Church&apos;s Facebook Pages or Instagram accounts, FL Social Hub stores
        that comment or message, your public name or username, and the time it was sent, so the church&apos;s media team can read and reply to it.
        We don&apos;t sell this data or share it outside the church&apos;s media team.
      </p>

      <h2 className="mt-8 text-lg font-bold">How to have your data deleted</h2>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
        <li>Contact First Love Church using the details in our <a className="font-semibold text-accent underline" href="https://firstlovecenter.com/privacy">privacy policy</a>, and ask for your FL Social Hub data to be deleted.</li>
        <li>Tell us your Facebook name or Instagram username so we can find your comments and messages.</li>
        <li>We delete them within 30 days and confirm when it&apos;s done.</li>
      </ol>
      <p className="mt-4 text-sm leading-relaxed">
        Deleting a comment or message on Facebook or Instagram itself doesn&apos;t remove our copy automatically, so please contact us as well.
        If you remove First Love Church&apos;s access in your Facebook or Instagram settings, we stop receiving anything new from you.
      </p>
      <p className="mt-8 text-xs text-muted">See also our <a className="underline" href="https://firstlovecenter.com/privacy">privacy policy</a> and <a className="underline" href="https://firstlovecenter.com/terms">terms</a>.</p>
    </main>
  );
}
