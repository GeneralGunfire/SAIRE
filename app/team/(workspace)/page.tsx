import type { Metadata } from "next";
import Link from "next/link";

import { requireTeam } from "@/lib/auth/team";
import { formatDate, listInvestigations, listSessions } from "@/lib/team/queries";
import { Empty, PageHeader, Section, SetupNotice, StatusBadge } from "@/components/team/ui";

export const metadata: Metadata = { title: "Dashboard — SAIRE Team" };

export default async function DashboardPage() {
  const me = await requireTeam();
  const [active, recent, sessions] = await Promise.all([
    listInvestigations({ status: "active", limit: 5 }),
    listInvestigations({ limit: 5 }),
    listSessions(),
  ]);

  const setupNeeded = active.setupNeeded || recent.setupNeeded;
  const failed = !setupNeeded && (active.failed || recent.failed);
  const live = sessions.rows.filter((s) => s.status === "live");
  const name = me.display_name ?? me.username;

  return (
    <>
      <PageHeader
        title={name ? `Welcome, ${name}.` : "Dashboard"}
        description="An overview of the team's work."
        action={{ href: "/team/investigations/new", label: "New investigation" }}
      />

      {setupNeeded && (
        <div className="mt-8">
          <SetupNotice />
        </div>
      )}
      {failed && (
        <p role="alert" className="text-destructive mt-8 text-sm">
          Some information could not be loaded. Refresh the page to try again.
        </p>
      )}

      <Section title="Active investigations" aside={<Link href="/team/investigations" className="hover:text-foreground">View all</Link>}>
        {active.rows.length === 0 ? (
          <Empty title="No active investigations.">
            When an investigation is marked active it appears here for quick access.
          </Empty>
        ) : (
          <InvestigationList rows={active.rows} />
        )}
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Recent projects">
          {recent.rows.length === 0 ? (
            <Empty title="Nothing here yet.">Start an investigation to see your recent projects.</Empty>
          ) : (
            <InvestigationList rows={recent.rows} />
          )}
        </Section>

        <Section title="Recent activity">
          <Empty title="No activity yet.">Updates to investigations will be listed here once the team starts working.</Empty>
        </Section>

        <Section title="Articles in progress">
          <Empty title="No articles yet.">Drafts will appear here once the Article Studio is available.</Empty>
        </Section>

        <Section title="Collaboration">
          {live.length === 0 ? (
            <Empty title="No live sessions.">Collaboration sessions are started from inside an investigation.</Empty>
          ) : (
            <ul className="divide-y">
              {live.map((s) => (
                <li key={s.id} className="py-3 text-sm">
                  {s.title}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

function InvestigationList({ rows }: { rows: Awaited<ReturnType<typeof listInvestigations>>["rows"] }) {
  return (
    <ul className="divide-y border-y">
      {rows.map((r) => (
        <li key={r.id}>
          <Link
            href={`/team/investigations/${r.id}`}
            className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-3.5 transition-colors"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.title}</span>
              <span className="text-muted-foreground block text-xs">Updated {formatDate(r.updated_at)}</span>
            </span>
            <StatusBadge status={r.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
