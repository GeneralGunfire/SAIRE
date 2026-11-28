import type { Metadata } from "next";

import { DashboardView } from "@/components/team/dashboard/dashboard-view";
import { requireTeam } from "@/lib/auth/team";
import { getDashboardData } from "@/lib/team/dashboard";

export const metadata: Metadata = { title: "Dashboard — SAIRE Team" };

export default async function DashboardPage() {
  const me = await requireTeam();
  const data = await getDashboardData(me.id);
  return <DashboardView data={data} name={me.display_name ?? me.username} />;
}
