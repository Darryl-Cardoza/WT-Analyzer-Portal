"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChipRow } from "@/components/chip-row";
import { getMe, getResidents } from "@/lib/api";
import { toggleValue, typeList } from "@/lib/alerts";
import { formatDateTime, formatMeters } from "@/lib/format";
import { ALERT_FILTERS, filterResidents, residentsHref, timeAgo, validAlertFilter } from "@/lib/residents";
import type { Coord } from "@/lib/residents";
import { displayZone } from "@/lib/timezone";
import { useApi } from "@/lib/use-api";
import { useZoneChoice } from "@/lib/zone-pref";

const input =
  "mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft";

const coords = (c: Coord) => `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`;
const mapLink = (c: Coord) => `https://www.google.com/maps?q=${c.lat},${c.lon}`;
// The counter is only there to make useApi run the request again: each press of Sync is a new key.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const loadResidents = (_sync: number) => getResidents();
const dash = <span className="text-muted">—</span>;

// Loads the site (for its time zone) and its residents once, then searches and filters them in the browser. A failure is thrown, so the app's error page shows it.
export function ResidentsView() {
  const sp = useSearchParams();
  const q = sp.get("q") ?? undefined;
  const alert = validAlertFilter(sp.get("alert") ?? undefined);
  const choice = useZoneChoice();
  const { data: me, error: meError } = useApi(getMe);
  const [syncs, setSyncs] = useState(0);
  const { data, error } = useApi(loadResidents, syncs);
  if (error || meError) throw error ?? meError;
  if (!data || !me) return <ResidentsSkeleton />;
  const zone = displayZone(choice, me.site?.timeZone ?? "UTC");

  const all = data.residents;
  const shown = filterResidents(all, q, alert);
  const href = (over: { q?: string; alert?: string }) => residentsHref({ q, alert, ...over });

  return (
    <>
      <form action="/residents/" className="grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-[1fr_auto] sm:items-end">
        {alert && <input type="hidden" name="alert" value={alert} />}
        <label className="text-xs font-semibold">
          Search resident
          <input name="q" type="text" defaultValue={q} placeholder="First name, last name or user ID" autoCapitalize="none" spellCheck={false} className={input} />
        </label>
        <button type="submit" className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
          Search
        </button>
      </form>

      <div className="mt-4">
        <ChipRow
          label="Alert"
          chips={[
            { label: "All", href: href({ alert: undefined }), active: !alert },
            ...ALERT_FILTERS.map((f) => ({ label: f.label, href: href({ alert: toggleValue(alert, f.key) }), active: typeList(alert).includes(f.key) })),
          ]}
        />
      </div>

      <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 text-sm font-semibold">
          <span>
            Residents ({shown.length} of {all.length})
          </span>
          <button type="button" onClick={() => setSyncs((n) => n + 1)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-brand-faint/60">
            Sync
          </button>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">{all.length === 0 ? "No residents at this site." : "No residents match."}</p>
        ) : (
          <table className="w-full min-w-[64rem] text-left text-xs">
            <thead className="text-muted">
              <tr>
                {["Sr No", "Weartech User ID", "First Name", "Last Name", "Device ID", "Last Location", "Last Packet", "Base Location", "Distance from Base", "Alert"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={r.weartechUserId} className="border-t border-line">
                  <td className="px-4 py-3">{i + 1}</td>
                  <td className="whitespace-nowrap px-4 py-3">{r.weartechUserId}</td>
                  <td className="px-4 py-3">{r.firstName ?? dash}</td>
                  <td className="px-4 py-3">{r.lastName ?? dash}</td>
                  <td className="px-4 py-3">{r.deviceId ?? dash}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {r.lastLocation ? (
                      <>
                        <a href={mapLink(r.lastLocation)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-dark underline-offset-2 hover:underline">
                          {coords(r.lastLocation)}
                        </a>
                        <div className="text-muted">{timeAgo(r.lastLocation.at)}</div>
                      </>
                    ) : (
                      dash
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {r.lastPacketAt ? (
                      <>
                        {formatDateTime(r.lastPacketAt, zone, true)}
                        <div className="text-muted">{timeAgo(r.lastPacketAt)}</div>
                      </>
                    ) : (
                      dash
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{r.baseLocation ? coords(r.baseLocation) : dash}</td>
                  <td className="whitespace-nowrap px-4 py-3">{r.distanceFromBaseMeters === null ? dash : formatMeters(r.distanceFromBaseMeters)}</td>
                  <td className="px-4 py-3">{r.alert ? ALERT_FILTERS.find((f) => f.key === r.alert)?.label : dash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export function ResidentsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4 motion-safe:animate-pulse">
      <div className="h-[84px] rounded-xl bg-white" />
      <div className="h-64 rounded-xl bg-white" />
    </div>
  );
}
