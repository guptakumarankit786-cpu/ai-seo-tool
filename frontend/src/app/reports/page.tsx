import { Suspense } from "react";
import { ReportsView } from "./reports-view";

export const metadata = { title: "Reports · AI SEO Tool" };

export default function ReportsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none">
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <ReportsView />
      </Suspense>
    </div>
  );
}
