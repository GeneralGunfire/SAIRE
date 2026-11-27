import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Team login — SAIRE" };

// A signed-in team member who opens the login page goes straight to the workspace.
async function SkipIfSignedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const { data: profile } = await supabase.from("profiles").select("account_type").eq("id", data.user.id).maybeSingle();
    if (profile?.account_type === "team") redirect("/team");
  }
  return null;
}

export default function TeamLoginPage() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <SkipIfSignedIn />
      </Suspense>
      <LoginForm type="team" />
    </AuthShell>
  );
}
