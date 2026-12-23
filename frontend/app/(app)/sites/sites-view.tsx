"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, SessionError, addSiteToOrganization, createSite, getOrganizations, getSites } from "@/lib/api";
import { SiteCardLink, TYPES } from "@/components/site-card";
import { useApi } from "@/lib/use-api";

const input =
  "mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft";

// useApi runs this again whenever its `version` argument changes: that is how the list reloads after a site is created.
const loadSites = () => getSites();
const loadOrganizations = () => getOrganizations(false); // names only

// Every site as a card, with a form to add one. A failure to load is thrown, so the app's error page shows it.
export function SitesView() {
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const { data, error } = useApi(loadSites, version);
  if (error) throw error;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Sites</h1>
          <p className="mt-1 text-sm text-muted">{data ? `${data.sites.length} active ${data.sites.length === 1 ? "site" : "sites"}` : "Loading sites…"}</p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            + New site
          </button>
        )}
      </div>

      {adding && (
        <NewSiteForm
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            setVersion((v) => v + 1);
          }}
        />
      )}

      {!data ? (
        <SitesSkeleton />
      ) : data.sites.length === 0 ? (
        <p className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-muted">No sites yet. Create the first one with “New site”.</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.sites.map((site) => (
            <li key={site.id}>
              <SiteCardLink site={site} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SitesSkeleton() {
  return (
    <div aria-busy="true" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-32 animate-pulse rounded-xl border border-line bg-white" />
      ))}
    </div>
  );
}

function NewSiteForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: () => void }) {
  const { replace } = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const organizations = useApi(loadOrganizations, 0);
  const options = organizations.data?.organizations;
  // Set once the site exists but linking it failed: submitting again only links, as a second create would be refused.
  const createdId = useRef<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "").trim();
    setPending(true);
    setError(undefined);
    try {
      createdId.current ??= (await createSite({
        name: field("name"),
        email: field("email"),
        address: field("address"),
        contact: field("contact"),
        type: field("type"),
      })).id;
      await addSiteToOrganization(field("organization"), createdId.current);
      onCreated(); // closes this form
    } catch (e) {
      if (e instanceof SessionError) {
        replace("/login?reason=expired");
        return;
      }
      const message = e instanceof ApiError ? e.message : "Cannot reach the server. Please try again shortly.";
      setError(createdId.current ? `The site was created, but not added to the organization: ${message} Press the button to try adding it again.` : message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} aria-label="New site" className="mt-6 grid gap-4 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
      <h2 className="text-base font-semibold sm:col-span-2">New site</h2>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad sm:col-span-2">
          {error}
        </p>
      )}
      {organizations.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad sm:col-span-2">
          Cannot load the organizations. Close the form and try again.
        </p>
      )}
      <label className="text-xs font-semibold sm:col-span-2">
        Organization
        <select name="organization" required defaultValue="" className={input}>
          <option value="" disabled>
            {!options ? "Loading organizations…" : options.length === 0 ? "Create an organization first" : "Choose an organization"}
          </option>
          {options?.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name ?? "Unnamed organization"}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold">
        Name
        <input name="name" required autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Email
        <input name="email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="office@your-site.org" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Address
        <input name="address" required autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Phone
        <input name="contact" type="tel" required autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Type
        <select name="type" required defaultValue="" className={input}>
          <option value="" disabled>
            Choose a type
          </option>
          {TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create site"}
        </button>
        <button type="button" onClick={() => (createdId.current ? onCreated() : onCancel())} disabled={pending} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-brand-faint">
          Cancel
        </button>
      </div>
    </form>
  );
}
