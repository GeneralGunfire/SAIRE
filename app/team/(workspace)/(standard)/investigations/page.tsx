import type { Metadata } from "next";
import Link from "next/link";

import { requireTeam } from "@/lib/auth/team";
import { STATUSES, formatDate, listInvestigations } from "@/lib/team/queries";
import { Empty, PageHeader, SetupNotice, StatusBadge } from "@/components/team/ui";

export const metadata: Metadata = { title: "Investigations — SAIRE Team" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireTeam();
  const sp = await searchParams;
  const q = first(sp.q).trim();
  const status = (STATUSES as readonly string[]).includes(first(sp.status)) ? first(sp.status) : "";

  const { rows, setupNeeded, failed } = await listInvestigations({ q: q || undefined, status: status || undefined });
  const filtering = !!q || !!status;

  return (
    <>
      <PageHeader
        title="Investigations"
        description="Each investigation is a workspace for the sources, evidence, data and writing behind one question."
        action={{ href: "/team/investigations/new", label: "New investigation" }}
      />

      {/* A plain GET form: works without JavaScript and keeps the filter in the URL. */}
      <form method="get" role="search" className="mt-10 flex flex-wrap gap-3">
        <label className="sr-only" htmlFor="q">
          Search investigations
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Search by title"
          className="border-input focus-visible:border-foreground h-10 min-w-0 flex-1 rounded-lg border bg-white px-4 text-sm outline-none sm:max-w-xs"
        />
        <label className="sr-only" htmlFor="status">
          Status
        </label>
        <select
          id="status"
          name="status"
          defaultValue={status}
          className="border-input focus-visible:border-foreground h-10 rounded-lg border bg-white px-3 text-sm outline-none"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <button type="submit" className="hover:bg-muted h-10 rounded-lg border px-4 text-sm font-medium transition-colors">
          Search
        </button>
        {filtering && (
          <Link href="/team/investigations" className="text-muted-foreground hover:text-foreground inline-flex h-10 items-center text-sm">
            Clear
          </Link>
        )}
      </form>

      <div className="mt-8">
        {setupNeeded ? (
          <SetupNotice />
        ) : failed ? (
          <Empty title="Could not load investigations.">Something went wrong reading the database. Try again in a moment.</Empty>
        ) : rows.length === 0 ? (
          filtering ? (
            <Empty title="No investigations match.">Try a different search or clear the filter.</Empty>
          ) : (
            <Empty title="No investigations yet.">Create the first one to open its workspace.</Empty>
          )
        ) : (
          <ul className="divide-y border-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/team/investigations/${r.id}`}
                  className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-4 transition-colors"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold tracking-tight">{r.title}</span>
                    {r.summary && <span className="text-muted-foreground mt-0.5 line-clamp-1 block text-sm">{r.summary}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-4">
                    <span className="text-muted-foreground text-xs max-sm:hidden">{formatDate(r.updated_at)}</span>
                    <StatusBadge status={r.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
