"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { LocationPicker } from "@/components/location-picker";
import { ApiError, SessionError, addCaregiver, addDevice, addResident, getPeople } from "@/lib/api";
import type { NewPerson } from "@/lib/api";
import { useApi } from "@/lib/use-api";

const input =
  "mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft";
const TABS = ["Residents", "Caregivers", "Devices"] as const;
type Tab = (typeof TABS)[number];

// useApi runs this again whenever its `version` argument changes: that is how the lists reload after something is added.
const loadPeople = (_version: number) => getPeople();

/** The residents, caregivers and devices of the site being worked in, with a form to add each. A failure to load is thrown, so the app's error page shows it. */
export function PeopleView() {
  const [tab, setTab] = useState<Tab>("Residents");
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);
  const { data, error } = useApi(loadPeople, version);
  if (error) throw error;

  const done = () => {
    setAdding(false);
    setVersion((v) => v + 1);
  };
  const select = (t: Tab) => {
    setTab(t);
    setAdding(false);
  };
  const count = (t: Tab) => (!data ? null : t === "Residents" ? data.residents.length : t === "Caregivers" ? data.caregivers.length : data.residents.reduce((n, r) => n + r.devices.length, 0));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-bold">People</h1>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            + Add {tab === "Residents" ? "resident" : tab === "Caregivers" ? "caregiver" : "device"}
          </button>
        )}
      </div>

      <div role="tablist" aria-label="People" className="mt-4 flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => select(t)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t}
            {data && <span className="ml-1.5 text-xs text-muted">{count(t)}</span>}
          </button>
        ))}
      </div>

      {adding && data && tab === "Residents" && <PersonForm label="New resident" residents caregivers={data.caregivers} onCancel={() => setAdding(false)} onDone={done} />}
      {adding && data && tab === "Caregivers" && <PersonForm label="New caregiver" onCancel={() => setAdding(false)} onDone={done} />}
      {adding && data && tab === "Devices" && <DeviceForm residents={data.residents} onCancel={() => setAdding(false)} onDone={done} />}

      {!data ? (
        <div aria-busy="true" className="mt-6 h-32 animate-pulse rounded-xl border border-line bg-white" />
      ) : (
        <div role="tabpanel" className="mt-6">
          {tab === "Residents" &&
            (data.residents.length === 0 ? (
              <Empty>No residents yet.</Empty>
            ) : (
              <Table head={["Name", "Email", "Room", "Fall profile", "Devices"]}>
                {data.residents.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-2 font-medium">{r.name}</td>
                    <td className="px-4 py-2 text-muted">{r.email}</td>
                    <td className="px-4 py-2">{r.room ?? "—"}</td>
                    <td className="px-4 py-2 capitalize">{r.fallProfile ?? "—"}</td>
                    <td className="px-4 py-2">{r.devices.length}</td>
                  </tr>
                ))}
              </Table>
            ))}
          {tab === "Caregivers" &&
            (data.caregivers.length === 0 ? (
              <Empty>No caregivers yet.</Empty>
            ) : (
              <Table head={["Name", "Email"]}>
                {data.caregivers.map((c) => (
                  <tr key={c.id} className="border-t border-line">
                    <td className="px-4 py-2 font-medium">{c.name}</td>
                    <td className="px-4 py-2 text-muted">{c.email}</td>
                  </tr>
                ))}
              </Table>
            ))}
          {tab === "Devices" &&
            (data.residents.every((r) => r.devices.length === 0) ? (
              <Empty>No devices yet.</Empty>
            ) : (
              <Table head={["Device ID", "Name", "Resident", "Active"]}>
                {data.residents.flatMap((r) =>
                  r.devices.map((d, i) => (
                    <tr key={`${r.id}-${d.deviceId}-${i}`}className="border-t border-line">
                      <td className="px-4 py-2 font-medium">{d.deviceId}</td>
                      <td className="px-4 py-2">{d.name ?? "—"}</td>
                      <td className="px-4 py-2">{r.name}</td>
                      <td className="px-4 py-2">{d.active ? "Yes" : "No"}</td>
                    </tr>
                  )),
                )}
              </Table>
            ))}
        </div>
      )}
    </>
  );
}

const Empty = ({ children }: { children: string }) => <p className="rounded-xl border border-line bg-white p-6 text-sm text-muted">{children}</p>;

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Runs `save`, then `onDone`; a failure is shown in the form and an ended session goes to the login page. */
function useSubmit(save: (form: FormData) => Promise<unknown>, onDone: () => void) {
  const { replace } = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await save(new FormData(event.currentTarget));
      onDone();
    } catch (e) {
      if (e instanceof SessionError) {
        replace("/login?reason=expired");
        return;
      }
      setError(e instanceof ApiError ? e.message : "Cannot reach the server. Please try again shortly.");
      setPending(false);
    }
  }
  return { error, pending, onSubmit };
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const mmddyyyy = (iso: string) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2-$3-$1"); // <input type="date"> gives yyyy-mm-dd, the API wants MM-DD-YYYY

function FormShell({ label, error, pending, onSubmit, onCancel, children }: { label: string; error?: string; pending: boolean; onSubmit: (e: FormEvent<HTMLFormElement>) => void; onCancel: () => void; children: React.ReactNode }) {
  return (
    <form onSubmit={onSubmit} aria-label={label} className="mt-6 grid gap-4 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
      <h2 className="text-base font-semibold sm:col-span-2">{label}</h2>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad sm:col-span-2">
          {error}
        </p>
      )}
      {children}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-brand-faint">
          Cancel
        </button>
      </div>
    </form>
  );
}

function PersonForm({ label, residents, caregivers = [], onCancel, onDone }: { label: string; residents?: boolean; caregivers?: { id: string; name: string }[]; onCancel: () => void; onDone: () => void }) {
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const { error, pending, onSubmit } = useSubmit(async (form) => {
    const person: NewPerson = {
      email: text(form, "email"),
      password: String(form.get("password") ?? ""),
      firstname: text(form, "firstname"),
      lastname: text(form, "lastname"),
      contact: text(form, "contact"),
      emergencyContact: text(form, "emergencyContact"),
      dob: mmddyyyy(text(form, "dob")),
      photo: form.get("photo") as File,
    };
    if (residents) {
      await addResident({ ...person, fallProfile: text(form, "fallProfile"), caregiverId: text(form, "caregiver"), deviceId: text(form, "deviceId"), baseLatitude: text(form, "baseLatitude"), baseLongitude: text(form, "baseLongitude") });
    } else await addCaregiver(person);
  }, onDone);

  return (
    <FormShell label={label} error={error} pending={pending} onSubmit={onSubmit} onCancel={onCancel}>
      <label className="text-xs font-semibold">
        First name
        <input name="firstname" required autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Last name
        <input name="lastname" required autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Email (their user ID)
        <input name="email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false} className={input} />
      </label>
      <label className="text-xs font-semibold">
        Password
        <input name="password" type="password" required autoComplete="new-password" className={input} />
        {residents && <span className="mt-1 block font-normal text-muted">8+ characters with upper and lower case, a digit and a symbol.</span>}
      </label>
      <label className="text-xs font-semibold">
        Phone
        <input name="contact" type="tel" required pattern="\d+" title="Digits only" autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Emergency contact
        <input name="emergencyContact" type="tel" required pattern="\d+" title="Digits only" autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Date of birth
        <input name="dob" type="date" required className={input} />
      </label>
      <label className="text-xs font-semibold">
        Photo
        <input name="photo" type="file" accept="image/*" required className={input} />
      </label>
      {residents && (
        <>
          <label className="text-xs font-semibold">
            Fall profile
            <select name="fallProfile" required defaultValue="" className={input}>
              <option value="" disabled>
                Choose a profile
              </option>
              <option value="low">Low risk</option>
              <option value="medium">Medium risk</option>
              <option value="high">High risk</option>
            </select>
          </label>
          <label className="text-xs font-semibold">
            Caregiver
            <select name="caregiver" required defaultValue="" className={input}>
              <option value="" disabled>
                {caregivers.length === 0 ? "Add a caregiver first" : "Choose a caregiver"}
              </option>
              {caregivers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Device ID
            <input name="deviceId" required inputMode="numeric" pattern="\d{8}" title="8 digits" autoComplete="off" className={input} />
          </label>
          <LocationPicker
            lat={lat}
            lon={lon}
            onPick={(a, o) => {
              setLat(a);
              setLon(o);
            }}
          />
          <label className="text-xs font-semibold">
            Base latitude
            <input name="baseLatitude" type="number" step="any" min="-90" max="90" required value={lat} onChange={(e) => setLat(e.target.value)} className={input} />
          </label>
          <label className="text-xs font-semibold">
            Base longitude
            <input name="baseLongitude" type="number" step="any" min="-180" max="180" required value={lon} onChange={(e) => setLon(e.target.value)} className={input} />
          </label>
        </>
      )}
    </FormShell>
  );
}

function DeviceForm({ residents, onCancel, onDone }: { residents: { id: string; name: string }[]; onCancel: () => void; onDone: () => void }) {
  const { error, pending, onSubmit } = useSubmit((form) => addDevice(text(form, "resident"), { deviceId: text(form, "deviceId"), deviceName: text(form, "deviceName") }), onDone);
  return (
    <FormShell label="New device" error={error} pending={pending} onSubmit={onSubmit} onCancel={onCancel}>
      <label className="text-xs font-semibold">
        Resident
        <select name="resident" required defaultValue="" className={input}>
          <option value="" disabled>
            Choose a resident
          </option>
          {residents.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold">
        Device ID
        <input name="deviceId" required inputMode="numeric" pattern="\d{8}" title="8 digits" autoComplete="off" className={input} />
      </label>
      <label className="text-xs font-semibold">
        Device name
        <input name="deviceName" autoComplete="off" className={input} />
      </label>
    </FormShell>
  );
}
