import { Suspense } from "react";
import { OrganizationDetailView, OrganizationDetailSkeleton } from "./organization-detail-view";

export const metadata = { title: "Organization | Wear-Tech Alert Analyzer" };

// One static page for every organization (/organization/?id=...): a static site cannot have a page per id.
export default function OrganizationPage() {
  return (
    <Suspense fallback={<OrganizationDetailSkeleton />}>
      <OrganizationDetailView />
    </Suspense>
  );
}
