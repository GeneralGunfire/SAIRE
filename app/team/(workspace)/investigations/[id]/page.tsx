import { notFound } from "next/navigation";

import { Empty, Section } from "@/components/team/ui";
import { countMembers, formatDate, getInvestigation } from "@/lib/team/queries";

const STATUS_COPY: Record<string, string> = {
  draft: "Draft",
  active: "Active",
  paused: "Paused",
  complete: "Complete",
  archived: "Archived",
};

export default async function InvestigationOverview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row } = await getInvestigation(id);
  if (!row) notFound();
  const members = await countMembers(id);

  return (
    <>
      <Section title="Summary">
        {row.summary ? (
          <p className="max-w-2xl leading-relaxed">{row.summary}</p>
        ) : (
          <Empty title="No summary yet.">Add a short description of the question and why it matters.</Empty>
        )}
      </Section>

      <Section title="Objectives">
        {row.objectives ? (
          <p className="max-w-2xl leading-relaxed whitespace-pre-line">{row.objectives}</p>
        ) : (
          <Empty title="No objectives set.">Objectives describe what this investigation should establish.</Empty>
        )}
      </Section>

      <Section title="Details">
        <dl className="grid max-w-xl grid-cols-[8rem_1fr] gap-y-3 text-sm">
          <dt className="text-muted-foreground">Status</dt>
          <dd>{STATUS_COPY[row.status] ?? row.status}</dd>
          <dt className="text-muted-foreground">Team members</dt>
          <dd>{members}</dd>
          <dt className="text-muted-foreground">Created</dt>
          <dd>{formatDate(row.created_at)}</dd>
          <dt className="text-muted-foreground">Last updated</dt>
          <dd>{formatDate(row.updated_at)}</dd>
        </dl>
      </Section>

      <Section title="Progress and activity">
        <Empty title="Nothing to show yet.">
          Progress and a history of changes will appear here as sources, evidence and notes are added.
        </Empty>
      </Section>
    </>
  );
}
