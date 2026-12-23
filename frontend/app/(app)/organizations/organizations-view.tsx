"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, SessionError, createOrganization, getOrganizations } from "@/lib/api";
import { useApi } from "@/lib/use-api";

const input =
  "mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft";

// useApi runs this again whenever its `version` argument changes: that is how the list reloads after one is created.
const loadOrganizations = () => getOrganizations();

// Every organization as a card, with a form to add one. A failure to load is thrown, so the app's error page shows it.
export function OrganizationsView() {
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const { data, error } = useApi(loadOrganizations, version);
  if (error) throw error;
  const count = data?.organizations.length ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Organizations</h1>
          <p className="mt-1 text-sm text-muted">{data ? `${count} active ${count === 1 ? "organization" : "organizations"}` : "Loading organizations…"}</p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            + New organization
          </button>
        )}
      </div>

      {adding && (
        <NewOrganizationForm
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            setVersion((v) => v + 1);
          }}
        />
      )}

      {!data ? (
        <div aria-busy="true" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-line bg-white" />
          ))}
        </div>
      ) : count === 0 ? (
        <p className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-muted">No organizations yet. Create the first one with “New organization”.</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.organizations.map((org) => (
            <li key={org.id}>
              <Link href={`/organization/?id=${encodeURIComponent(org.id)}`} className="block h-full rounded-xl hover:ring-2 hover:ring-brand-soft">
                <article className="h-full rounded-xl border border-line bg-white p-4">
                  <h2 className="break-words text-base font-semibold">{org.name ?? "Unnamed organization"}</h2>
                  <p className="mt-3 text-sm text-muted">{org.siteCount === 1 ? "1 site" : `${org.siteCount} sites`}</p>
                </article>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function NewOrganizationForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: () => void }) {
  const { replace } = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    setPending(true);
    setError(undefined);
    try {
      await createOrganization(name);
      onCreated(); // closes this form
    } catch (e) {
      if (e instanceof SessionError) {
        replace("/login?reason=expired");
        return;
      }
      setError(e instanceof ApiError ? e.message : "Cannot reach the server. Please try again shortly.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} aria-label="New organization" className="mt-6 grid gap-4 rounded-xl border border-line bg-white p-4 sm:max-w-md">
      <h2 className="text-base font-semibold">New organization</h2>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
          {error}
        </p>
      )}
      <label className="text-xs font-semibold">
        Name
        <input name="name" required autoComplete="off" className={input} />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create organization"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-brand-faint">
          Cancel
        </button>
      </div>
    </form>
  );
}
