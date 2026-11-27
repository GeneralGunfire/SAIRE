import Link from "next/link";
import { notFound } from "next/navigation";

import { InvestigationTabs } from "@/components/team/investigation-tabs";
import { SetupNotice, StatusBadge } from "@/components/team/ui";
import { requireTeam } from "@/lib/auth/team";
import { getInvestigation } from "@/lib/team/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Project frame: title, status and the seven module tabs. Access is enforced by row-level security. */
export default async function InvestigationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  await requireTeam();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { row, setupNeeded } = await getInvestigation(id);
  if (setupNeeded) return <SetupNotice />;
  if (!row) notFound(); // either it does not exist or this account is not a member

  return (
    <>
      <Link href="/team/investigations" className="text-muted-foreground hover:text-foreground text-sm">
        ← Investigations
      </Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <h1 className="max-w-2xl text-3xl font-bold tracking-[-0.025em] text-balance sm:text-4xl">{row.title}</h1>
        <StatusBadge status={row.status} />
      </div>
      <InvestigationTabs id={id} />
      <div>{children}</div>
    </>
  );
}
