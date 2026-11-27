import { Suspense } from "react";

import { WorkspaceNav } from "@/components/team/workspace-nav";
import { requireTeam } from "@/lib/auth/team";

// Every team page renders inside this frame, and every request is gated by proxy.ts as well as here.
async function Frame({ children }: { children: React.ReactNode }) {
  const me = await requireTeam();
  const name = me.display_name ?? me.username ?? "Team member";

  return (
    <div className="bg-background text-foreground min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <WorkspaceNav name={name} />
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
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
