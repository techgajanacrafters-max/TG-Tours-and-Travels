export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2">
        <div className="h-8 w-48 rounded-md bg-muted" />
        <div className="h-4 w-80 max-w-full rounded-md bg-muted/70" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl border bg-card/70 p-4">
            <div className="h-3.5 w-24 rounded bg-muted" />
            <div className="mt-3 h-7 w-20 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="h-72 rounded-xl border bg-card/70 p-4">
        <div className="h-4 w-40 rounded bg-muted" />
        <div className="mt-4 space-y-3">
          <div className="h-10 rounded bg-muted/60" />
          <div className="h-10 rounded bg-muted/50" />
          <div className="h-10 rounded bg-muted/40" />
        </div>
      </div>
    </div>
  );
}
