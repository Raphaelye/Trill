// Every (app) page checks the session first (`await auth.protect()`), which is request-time work,
// so with Cache Components the page streams in behind this boundary while the app shell shows.
export default function AppLoading() {
  return (
    <p className="sr-only" role="status">
      Loading…
    </p>
  );
}
