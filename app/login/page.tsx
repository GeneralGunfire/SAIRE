import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Reader login — SAIRE" };

export default function ReaderLoginPage() {
  return (
    <AuthShell>
      <LoginForm type="reader" />
    </AuthShell>
  );
}
