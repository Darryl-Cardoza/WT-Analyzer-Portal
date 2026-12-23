import { Suspense } from "react";
import { ResidentsSkeleton, ResidentsView } from "./residents-view";

export const metadata = { title: "Residents | Wear-Tech Alert Analyzer" };

export default function ResidentsPage() {
  return (
    // data-wide: the layout drops its max width when a page has this, so the table can use the full screen.
    <div data-wide>
      <h1 className="text-2xl font-bold">Residents</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Where each resident at your site was last seen, and who has an alert raised.</p>
      {/* The view reads the URL, so a static build needs it behind Suspense */}
      <Suspense fallback={<ResidentsSkeleton />}>
        <ResidentsView />
      </Suspense>
    </div>
  );
}
