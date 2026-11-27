import type { Metadata } from "next";

import { requireTeam } from "@/lib/auth/team";
import { PageHeader, Section } from "@/components/team/ui";

export const metadata: Metadata = { title: "Settings — SAIRE Team" };

export default async function SettingsPage() {
  const me = await requireTeam();

  return (
    <>
      <PageHeader title="Settings" description="Your team account." />
      <Section title="Account">
        <dl className="grid max-w-xl grid-cols-[8rem_1fr] gap-y-3 text-sm">
          <dt className="text-muted-foreground">Username</dt>
          <dd>{me.username ?? "—"}</dd>
          <dt className="text-muted-foreground">Account type</dt>
          <dd>Team</dd>
        </dl>
        <p className="text-muted-foreground mt-6 max-w-md text-sm">
          Team accounts are created by an administrator. To change your password, ask an administrator.
        </p>
      </Section>
    </>
  );
}
