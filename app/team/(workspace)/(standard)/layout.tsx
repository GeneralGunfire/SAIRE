export default function StandardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
      {/* Pages that mark their root with data-wide (the dashboard) get a wider measure. */}
      <div className="mx-auto max-w-5xl has-[[data-wide]]:max-w-7xl">{children}</div>
    </div>
  );
}
