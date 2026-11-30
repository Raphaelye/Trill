import { LoadingStatus } from "@/components/app-shell/LoadingStatus";

// Covers page loads while a page streams in behind the app shell. It sits above the layout every
// (app) route shares, so it does NOT cover client navigations between them: a page that reads
// `params`/`searchParams` (URL data) needs its own <Suspense> (see dashboard, account, signal).
export default function AppLoading() {
  return <LoadingStatus />;
}
