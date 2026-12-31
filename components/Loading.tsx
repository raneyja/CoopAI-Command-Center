export function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="working-dot" aria-hidden="true" />
      Loading…
    </div>
  );
}
