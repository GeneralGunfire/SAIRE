// Shown while a team page loads. Plain placeholder bars, no spinner.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="bg-muted h-9 w-64 rounded" />
      <div className="bg-muted mt-3 h-4 w-96 max-w-full rounded" />
      <div className="mt-14 space-y-4">
        <div className="bg-muted h-4 w-40 rounded" />
        <div className="bg-muted h-14 w-full rounded" />
        <div className="bg-muted h-14 w-full rounded" />
      </div>
    </div>
  );
}
