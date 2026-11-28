import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireTeam } from "@/lib/auth/team";
import { getSessionBundle } from "@/lib/work-sessions/queries";
import { ArchivedSession } from "@/components/work-sessions/archived-session";
import { SessionWorkspace } from "@/components/work-sessions/session-workspace";
import { SetupNotice } from "@/components/team/ui";

export const metadata: Metadata = { title: "Work Session — SAIRE Team" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One route, two states. An open session shows the live workspace; a completed one shows its read-only archive.
 * A session you are not a participant of is a plain 404: knowing the id gives nothing.
 */
export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireTeam();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const bundle = await getSessionBundle(id);
  if (bundle === "setup") {
    return (
      <div className="p-8">
        <SetupNotice />
      </div>
    );
  }
  if (!bundle) notFound();

  if (bundle.session.status === "completed") return <ArchivedSession bundle={bundle} meId={me.id} />;

  return (
    <SessionWorkspace
      session={bundle.session}
      me={{ id: me.id, name: me.display_name ?? me.username ?? "You" }}
      people={bundle.people}
      notes={bundle.notes}
      shapes={bundle.shapes}
      captures={bundle.captures}
      events={bundle.events}
      invite={bundle.invite}
    />
  );
}
