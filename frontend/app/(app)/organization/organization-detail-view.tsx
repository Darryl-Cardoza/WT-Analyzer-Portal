"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SiteCardView } from "@/components/site-card";
import { ApiError, getOrganizationSites } from "@/lib/api";
import { param } from "@/lib/alerts";
import { useApi } from "@/lib/use-api";

/** No id is the same as an unknown one: not found. */
const load = (id: string | undefined) => (id ? getOrganizationSites(id) : Promise.reject(new ApiError(404, "No organization id")));

export function OrganizationDetailSkeleton() {
  return <div aria-busy="true" className="h-24 animate-pulse rounded-xl border border-line bg-white" />;
}

// One static page for every organization: the id is in the URL (?id=...). It reads the URL, so the page wraps it in <Suspense>.
export function OrganizationDetailView() {
  const { data, error, loading } = useApi(load, param(useSearchParams(), "id"));

  if (loading) return <OrganizationDetailSkeleton />;
  if (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return (
        <div className="rounded-xl border border-line bg-white px-6 py-12 text-center">
          <h1 className="text-lg font-semibold">Not found</h1>
          <p className="mt-1 text-sm text-muted">This organization doesn&apos;t exist.</p>
          <Link href="/organizations/" className="mt-5 inline-block rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            Back to organizations
          </Link>
        </div>
      );
    }
    throw error;
  }
  if (!data) return <OrganizationDetailSkeleton />;

  const { organization, sites } = data;
  return (
    <>
      <Link href="/organizations/" className="text-sm font-medium text-brand-dark hover:underline">
        ← Organizations
      </Link>
      <h1 className="mt-4 text-2xl font-bold">{organization.name ?? "Unnamed organization"}</h1>
      <p className="mt-1 text-sm text-muted">{sites.length === 1 ? "1 site" : `${sites.length} sites`}</p>
      {sites.length === 0 ? (
        <p className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-muted">No sites in this organization yet.</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {sites.map((site) => (
            <li key={site.id}>
              <SiteCardView site={site} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
