"use client";

import Link from "next/link";

export default function WorkspaceError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="max-w-lg">
      <h1 className="text-3xl font-bold tracking-[-0.025em]">Something went wrong.</h1>
      <p className="text-muted-foreground mt-3">
        This page could not be loaded. Your work has not been lost. Try again, or go back to the dashboard.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="bg-primary text-primary-foreground hover:bg-primary/85 h-10 rounded-lg px-4 text-sm font-medium transition-colors"
        >
          Try again
        </button>
        <Link href="/team" className="hover:bg-muted inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium transition-colors">
          Dashboard
        </Link>
      </div>
    </div>
  );
}
