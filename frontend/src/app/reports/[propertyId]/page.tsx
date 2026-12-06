import { Suspense } from "react";
import { ClientReportView } from "./client-report-view";

export const metadata = { title: "Client report · AI SEO Tool" };

export default function ClientReportPage({ params }: PageProps<"/reports/[propertyId]">) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none">
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <ClientReportView params={params} />
      </Suspense>
    </div>
  );
}
