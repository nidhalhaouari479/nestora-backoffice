// Shown instantly when a sidebar link is clicked, while the page loads its data.
export default function PortalLoading() {
  return (
    <div className="page page-loading" role="status" aria-live="polite">
      <span className="sr-only">Chargement…</span>
      <div className="skeleton skeleton-eyebrow" />
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-text" />
      <div className="skeleton-kpis">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton skeleton-kpi" />)}
      </div>
      <div className="skeleton skeleton-table" />
    </div>
  );
}
