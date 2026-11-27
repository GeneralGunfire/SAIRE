import type { Metadata } from "next";

import { PlaceholderNotice } from "@/components/auth/placeholder-notice";

export const metadata: Metadata = { title: "Reader area — SAIRE" };

// Placeholder destination for reader accounts.
export default function ReaderAreaPage() {
  return (
    <PlaceholderNotice
      label="Reader account"
      title="Reader area."
      body="Your reader area is coming soon. This is where you will find our latest articles, research and updates."
      links={[
        { href: "/", text: "Back to site", primary: true },
        { href: "/login", text: "Log out" },
      ]}
    />
  );
}
