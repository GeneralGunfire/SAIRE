import type { Metadata } from "next";
import Link from "next/link";

import { requireTeam } from "@/lib/auth/team";
import { listInvestigations } from "@/lib/team/queries";
import { listSessions } from "@/lib/work-sessions/queries";
import { CreateSessionForm, JoinSessionForm } from "@/components/work-sessions/session-forms";
import { Empty, PageHeader, Section, SetupNotice } from "@/components/team/ui";

export const metadata: Metadata = { title: "Work Sessions — SAIRE Team" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUS = { waiting: "Waiting", live: "Live", completed: "Completed" } as const;

export default async function WorkSessionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireTeam();
  const sp = await searchParams;
  const code = first(sp.code).slice(0, 20);
  const preselect = first(sp.investigation).slice(0, 40);
  const [open, invs] = await Promise.all([listSessions({ status: "open" }), listInvestigations({ limit: 100 })]);

  return (
    <>
      <PageHeader
        title="Work Sessions"
        description="Share a screen with a teammate, mark it up together, and keep shared notes. Everything is saved to the session."
      />

      {open.setupNeeded && (
        <div className="mt-8">
          <SetupNotice />
        </div>
      )}

      <div className="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <section aria-labelledby="start-title">
          <h2 id="start-title" className="border-b pb-3 text-sm font-semibold">Start a session</h2>
          <div className="pt-5">
            <CreateSessionForm investigations={invs.rows.map((i) => ({ id: i.id, title: i.title }))} preselect={preselect} />
          </div>
        </section>
        <section aria-labelledby="join-title">
          <h2 id="join-title" className="border-b pb-3 text-sm font-semibold">Join with a code</h2>
          <div className="pt-5">
            <p className="text-muted-foreground mb-4 max-w-sm text-sm">Someone on the team can give you a code or a link. Joining is only possible with a valid, unexpired invitation.</p>
            <JoinSessionForm initialCode={code} />
          </div>
        </section>
      </div>

      <Section title="Your open sessions" aside={<Link href="/team/work-sessions/archive" className="hover:text-foreground">Archive →</Link>}>
        {open.failed ? (
          <Empty title="Could not load your sessions.">Something went wrong reading the database. Try again in a moment.</Empty>
        ) : open.rows.length === 0 ? (
          <Empty title="No open sessions.">Start one above, or join with a code. Finished sessions are in the archive.</Empty>
        ) : (
          <ul className="divide-y border-y">
            {open.rows.map((s) => (
              <li key={s.id}>
                <Link href={`/team/work-sessions/${s.id}`} className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-3.5 transition-colors">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{s.title}</span>
                    <span className="text-muted-foreground block text-xs">
                      {s.people} participant{s.people === 1 ? "" : "s"} · started {new Date(s.created_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </span>
                  <span className="text-muted-foreground inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium">{STATUS[s.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
