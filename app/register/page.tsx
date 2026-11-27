import type { Metadata } from "next";

import { PlaceholderNotice } from "@/components/auth/placeholder-notice";

export const metadata: Metadata = { title: "Create a reader account — SAIRE" };

// Placeholder: the reader registration flow has not been built yet.
export default function RegisterPage() {
  return (
    <PlaceholderNotice
      label="Reader account"
      title="Create your account."
      body="Reader registration is coming soon. Once it opens, you will be able to create an account here to read our latest articles and research."
      links={[
        { href: "/login", text: "Back to reader login", primary: true },
        { href: "/", text: "Back to site" },
      ]}
    />
  );
}
