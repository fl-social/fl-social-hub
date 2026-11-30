import { requireMember } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { InboxView } from "@/components/inbox-view";

export default async function InboxPage() {
  const me = await requireMember();
  return (
    <>
      <PageHeader
        title="Inbox"
        doodle="letter"
        subtitle="Every comment and message from First Love's channels, in one place, so nobody is left without a reply."
      />
      <InboxView canReply={me.canReply} />
    </>
  );
}
