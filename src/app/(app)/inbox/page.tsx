import { requireMember } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { InboxView } from "@/components/inbox-view";
import { listMembers } from "@/lib/data";
import { groupScope } from "@/lib/groups";
import { getInboxSettings, listInbox } from "@/lib/inbox";
import { geminiConfigured } from "@/lib/gemini";
import { can } from "@/lib/permissions";
import { displayName } from "@/lib/member-name";
import { listConnections } from "@/lib/connections";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const me = await requireMember();
  const { open } = await searchParams;
  const scope = await groupScope(me);
  const [messages, members, settings, conns] = await Promise.all([listInbox(), listMembers(), getInboxSettings(), listConnections()]);
  const metaConns = conns.filter((c) => c.platform === "facebook" || c.platform === "instagram");
  const lastChecked = metaConns.map((c) => c.syncedAt).filter(Boolean).sort().at(0);
  return (
    <>
      <PageHeader
        title="Inbox"
        doodle="letter"
        subtitle="Every comment and message from First Love's channels, in one place, so nobody is left without a reply."
      />
      <InboxView
        canReply={me.canReply}
        canTriage={can.createPost(me)}
        messages={messages.filter(scope.inScope)}
        members={members.map((m) => ({ id: m.id, name: displayName(m) }))}
        meId={me.id}
        autoGroup={!!settings.autoGroup}
        canToggleAuto={can.approve(me)}
        aiEnabled={geminiConfigured()}
        sampleAllowed={process.env.NODE_ENV !== "production" && (process.env.DATA_BACKEND ?? "local") === "local"}
        openId={open}
        groups={scope.active === "all" && scope.groups.length > 1 ? scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color })) : []}
        defaultGroupId={scope.defaultId}
        lastChecked={lastChecked}
        hasConnections={conns.length > 0}
      />
    </>
  );
}
