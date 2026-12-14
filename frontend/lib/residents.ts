// Types and the pure helpers behind the Residents page.

export interface Coord {
  lat: number;
  lon: number;
}

export type ResidentAlert = "DOOR" | "NEST" | "FALL";

export interface Resident {
  weartechUserId: string;
  firstName: string | null;
  lastName: string | null;
  deviceId: string | null;
  lastLocation: (Coord & { at: string | null }) | null;
  /** When the resident's latest packet arrived (any packet; the location's own time can be older). */
  lastPacketAt: string | null;
  baseLocation: Coord | null;
  distanceFromBaseMeters: number | null;
  /** The latest Door / Nest / Fall alert that is raised (not resolved), or null. */
  alert: ResidentAlert | null;
}

export const ALERT_FILTERS: { key: ResidentAlert | "NONE"; label: string }[] = [
  { key: "DOOR", label: "Door" },
  { key: "NEST", label: "Nest" },
  { key: "FALL", label: "Fall" },
  { key: "NONE", label: "No alert" },
];

/** Only known filter keys are accepted from the URL; the result is those keys in chip order, comma separated, or undefined. */
export function validAlertFilter(value: string | undefined) {
  const wanted = new Set((value ?? "").split(","));
  const valid = ALERT_FILTERS.filter((f) => wanted.has(f.key)).map((f) => f.key);
  return valid.length ? valid.join(",") : undefined;
}

/**
 * Residents matching the search (first name, last name, "first last", or user ID; any case) and the alert filter
 * (any selected type, or "NONE" for residents with no raised alert).
 */
export function filterResidents(residents: Resident[], query: string | undefined, alert: string | undefined): Resident[] {
  const q = (query ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const wanted = alert ? alert.split(",") : [];
  return residents.filter((r) => {
    const name = [r.firstName, r.lastName].filter(Boolean).join(" ").toLowerCase();
    const hit = !q || name.includes(q) || r.weartechUserId.toLowerCase().includes(q);
    const flagged = !wanted.length || wanted.includes(r.alert ?? "NONE");
    return hit && flagged;
  });
}

/** "4 min ago", "3 h ago", "2 d ago"; "—" when the time is unknown. */
export function timeAgo(at: string | null | undefined, now: number = Date.now()): string {
  const ms = at ? now - new Date(at).getTime() : NaN;
  if (!Number.isFinite(ms)) return "—";
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

/** Link to the Residents page with these filters; blank ones are left out of the URL. */
export function residentsHref({ q, alert }: { q?: string; alert?: string }): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (alert) params.set("alert", alert);
  const query = params.toString();
  return query ? `/residents/?${query}` : "/residents/";
}
