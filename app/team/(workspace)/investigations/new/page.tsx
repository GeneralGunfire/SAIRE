import type { Metadata } from "next";

import { requireTeam } from "@/lib/auth/team";
import { NewInvestigationForm } from "@/components/team/new-investigation-form";
import { PageHeader } from "@/components/team/ui";

export const metadata: Metadata = { title: "New investigation — SAIRE Team" };

export default async function NewInvestigationPage() {
  await requireTeam();
  return (
    <>
      <PageHeader title="New investigation" description="Start with a title. You can add detail later." />
      <NewInvestigationForm />
    </>
  );
}
