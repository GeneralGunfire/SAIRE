import { notFound } from "next/navigation";

import { Empty, ModulePlaceholder, Section } from "@/components/team/ui";
import { investigationModules } from "@/lib/team/nav";
import { formatDate, listSessions } from "@/lib/team/queries";

export default async function InvestigationModule({ params }: { params: Promise<{ id: string; module: string }> }) {
  const { id, module: slug } = await params;
  const mod = investigationModules[slug];
  if (!mod) notFound();

  if (slug === "collaborate") return <Collaborate id={id} />;

  return (
    <>
      <p className="text-muted-foreground mt-8 max-w-xl">{mod.description}</p>
      <ModulePlaceholder will={mod.will} />
    </>
  );
}

/**
 * Integration point for the screen-sharing feature. Sessions are linked to this investigation through
 * saire.collab_sessions (metadata only). The live screen-share UI is NOT embedded yet: see docs/team-platform.md.
 */
async function Collaborate({ id }: { id: string }) {
  const { rows, setupNeeded } = await listSessions(id);

  return (
    <>
      <p className="text-muted-foreground mt-8 max-w-xl">Collaboration sessions and screen sharing for this investigation.</p>

      <Section title="Sessions">
        {setupNeeded || rows.length === 0 ? (
          <Empty title="No sessions yet.">
            Screen sharing will be started from here, and each session will be linked to this investigation.
          </Empty>
        ) : (
          <ul className="divide-y border-y">
            {rows.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3.5 text-sm">
                <span className="font-medium">{s.title}</span>
                <span className="text-muted-foreground">
                  {s.status === "live" ? "Live" : s.status === "ended" ? "Ended" : "Scheduled"} · {formatDate(s.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Start a session">
        <button
          type="button"
          disabled
          className="bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium opacity-50"
        >
          Start screen sharing
        </button>
        <p className="text-muted-foreground mt-3 max-w-md text-sm">
          Available once the existing screen-share feature has been integrated.
        </p>
      </Section>
    </>
  );
}
