import { notFound, redirect } from "next/navigation";

import { requireTeam } from "@/lib/auth/team";
import { ModulePlaceholder, PageHeader } from "@/components/team/ui";
import { sections } from "@/lib/team/nav";

// Top-level modules that are scaffolded but not built yet: /team/repository, /data, /analysis, /studio, /collaboration.
export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  await requireTeam();
  const { section } = await params;
  if (section === "collaboration") redirect("/team/work-sessions"); // replaced by Work Sessions
  const s = sections[section];
  if (!s) notFound();

  return (
    <>
      <PageHeader title={s.title} description={s.description} />
      <ModulePlaceholder will={s.will} />
    </>
  );
}
