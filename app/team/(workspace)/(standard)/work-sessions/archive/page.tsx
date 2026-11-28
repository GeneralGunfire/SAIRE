import type { Metadata } from "next";
import Link from "next/link";

import { requireTeam } from "@/lib/auth/team";
import { listSessions } from "@/lib/work-sessions/queries";
import { formatDuration } from "@/lib/work-sessions/types";
import { Empty, PageHeader, SetupNotice } from "@/components/team/ui";

export const metadata: Metadata = { title: "Session archive — SAIRE Team" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireTeam();
  const sp = await searchParams;
  const q = first(sp.q).trim();
  const from = DATE.test(first(sp.from)) ? first(sp.from) : "";
  const to = DATE.test(first(sp.to)) ? first(sp.to) : "";
  const { rows, setupNeeded, failed } = await listSessions({ status: "completed", q: q || undefined, from: from || undefined, to: to || undefined });
  const filtering = !!(q || from || to);

  return (
    <>
      <Link href="/team/work-sessions" className="text-muted-foreground hover:text-foreground text-sm">← Work Sessions</Link>
      <div className="mt-4">
        <PageHeader title="Session archive" description="Completed sessions you took part in, with their notes, action items and captures." />
      </div>

      <form method="get" role="search" className="mt-10 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <label htmlFor="q" className="sr-only">Search sessions</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search by title" className="border-input focus-visible:border-foreground h-10 w-full rounded-lg border bg-white px-4 text-sm outline-none" />
        </div>
        <div>
          <label htmlFor="from" className="text-muted-foreground block text-xs">From</label>
          <input id="from" name="from" type="date" defaultValue={from} className="border-input h-10 rounded-lg border bg-white px-3 text-sm" />
        </div>
        <div>
          <label htmlFor="to" className="text-muted-foreground block text-xs">To</label>
          <input id="to" name="to" type="date" defaultValue={to} className="border-input h-10 rounded-lg border bg-white px-3 text-sm" />
        </div>
        <button type="submit" className="hover:bg-muted h-10 rounded-lg border px-4 text-sm font-medium transition-colors">Filter</button>
        {filtering && <Link href="/team/work-sessions/archive" className="text-muted-foreground hover:text-foreground inline-flex h-10 items-center text-sm">Clear</Link>}
      </form>

      <div className="mt-8">
        {setupNeeded ? (
          <SetupNotice />
        ) : failed ? (
          <Empty title="Could not load the archive.">Something went wrong reading the database. Try again in a moment.</Empty>
        ) : rows.length === 0 ? (
          filtering ? <Empty title="No sessions match.">Try a different search or date range.</Empty> : <Empty title="The archive is empty.">Sessions appear here once they have been ended.</Empty>
        ) : (
          <ul className="divide-y border-y">
            {rows.map((s) => (
              <li key={s.id}>
                <Link href={`/team/work-sessions/${s.id}`} className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-4 transition-colors">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold tracking-tight">{s.title}</span>
                    <span className="text-muted-foreground block text-xs">
                      {new Date(s.ended_at ?? s.created_at).toLocaleDateString("en-ZA", { dateStyle: "medium" })} · {s.people} participant{s.people === 1 ? "" : "s"}
                      {formatDuration(s.started_at ?? s.created_at, s.ended_at) ? ` · ${formatDuration(s.started_at ?? s.created_at, s.ended_at)}` : ""}
                    </span>
                  </span>
                  <span className="text-muted-foreground text-sm">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
