import { Suspense } from "react";

import { WorkspaceNav } from "@/components/team/workspace-nav";
import { requireTeam } from "@/lib/auth/team";

// Every team page renders inside this frame, and every request is gated by proxy.ts as well as here.
// Padding and width are decided by the nested layouts: (standard) for ordinary pages, (session) for the live
// work-session screen, which uses the full width.
async function Frame({ children }: { children: React.ReactNode }) {
  const me = await requireTeam();
  const name = me.display_name ?? me.username ?? "Team member";

  return (
    <div className="bg-background text-foreground min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <WorkspaceNav name={name} />
      <main className="team-scroll min-w-0">{children}</main>
    </div>
  );
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="bg-background min-h-dvh" />}>
      <Frame>{children}</Frame>
    </Suspense>
  );
}
