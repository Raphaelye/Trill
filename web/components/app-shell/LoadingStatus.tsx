/** Suspense fallback inside the app shell: nothing visible, a status for screen readers. */
export function LoadingStatus() {
  return (
    <p className="sr-only" role="status">
      Loading…
    </p>
  );
}
