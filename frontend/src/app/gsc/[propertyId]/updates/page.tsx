import { Suspense } from "react";
import { UpdatesView } from "./updates-view";

export const metadata = { title: "Google updates · AI SEO Tool" };

export default function GscUpdatesPage({ params }: PageProps<"/gsc/[propertyId]/updates">) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <UpdatesView params={params} />
      </Suspense>
    </div>
  );
}
