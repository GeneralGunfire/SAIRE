import Link from "next/link";
import { notFound } from "next/navigation";

import { Empty, ModulePlaceholder, Section } from "@/components/team/ui";
import { investigationModules } from "@/lib/team/nav";
import { formatDate } from "@/lib/team/queries";
import { listInvestigationSessions } from "@/lib/work-sessions/queries";

const SESSION_STATUS = { waiting: "Waiting", live: "Live", completed: "Completed" } as const;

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

/** Work Sessions linked to this investigation. Starting one pre-selects this investigation. */
async function Collaborate({ id }: { id: string }) {
  const { rows, setupNeeded } = await listInvestigationSessions(id);

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted-foreground max-w-xl">Work sessions for this investigation: shared screens, annotations, notes and captures.</p>
        <Link
          href={`/team/work-sessions?investigation=${id}`}
          className="bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors"
        >
          Start a work session
        </Link>
      </div>

      <Section title="Sessions">
        {setupNeeded || rows.length === 0 ? (
          <Empty title="No sessions yet.">Sessions started for this investigation appear here. You only see sessions you took part in.</Empty>
        ) : (
          <ul className="divide-y border-y">
            {rows.map((s) => (
              <li key={s.id}>
                <Link href={`/team/work-sessions/${s.id}`} className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-3.5 text-sm transition-colors">
                  <span className="font-medium">{s.title}</span>
                  <span className="text-muted-foreground">
                    {SESSION_STATUS[s.status]} · {formatDate(s.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
