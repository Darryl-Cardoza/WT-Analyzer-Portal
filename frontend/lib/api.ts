import type { AlertDetail, SearchResponse } from "./alerts";
import type { Resident as ResidentStatus } from "./residents"; // the Residents page's rows; `Resident` below is the People page's
import { clearToken, getRole, getSite, getToken, getUser } from "./session";
import type { Role } from "./session";

// The analyzer API: Mahi-Backend's /api/alert-analyzer routes, called straight from the browser. NEXT_PUBLIC_ values are
// public and fixed at build time (rebuild after changing them); there is no secret in this app.
export const API_URL = process.env.NEXT_PUBLIC_ANALYZER_API_URL ?? "http://localhost:4000";

/** A non-2xx answer from the API (other than a refused session, which is a SessionError). */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** No token, or the API refused it (expired, revoked, no longer a site admin). The session is already cleared: show the login page. */
export class SessionError extends Error {
  constructor() {
    super("Your session has ended");
  }
}

/** A super admin names the site they are viewing; for a site admin the API uses their own and ignores this. */
const siteHeader = (): Record<string, string> => {
  const site = getRole() === "super_admin" ? getSite() : null;
  return site ? { "x-site-id": site.id } : {};
};

/** GET a protected API route as the signed-in admin, or POST `body` as JSON when one is given. Browser only. */
export async function apiFetch<T>(path: string, body?: unknown): Promise<T> {
  const token = getToken();
  if (!token) throw new SessionError();

  const res = await fetch(`${API_URL}${path}`, {
    headers: {
      "x-access-token": token,
      ...siteHeader(),
      "ngrok-skip-browser-warning": "true", // ngrok header: dev tunnel only, harmless elsewhere
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) {
    clearToken();
    throw new SessionError();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    throw new ApiError(res.status, typeof body?.message === "string" ? body.message : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export interface Me {
  weartechUserId: string;
  role: Role;
  site: { id: string; name: string | null; timeZone: string } | null; // null for a super admin: they have no site of their own
}

// The header and the page both need /me: ask once per token. Keyed by token so a new sign-in is never served the previous user.
let cachedMe: { token: string | null; request: Promise<Me> } | null = null;
export function getMe(): Promise<Me> {
  // A super admin has no site of their own: with none chosen, who they are comes from the sign-in.
  const superAdmin = getRole() === "super_admin";
  const chosen = superAdmin ? getSite()?.id ?? null : null;
  if (superAdmin && !chosen) return Promise.resolve({ weartechUserId: getUser() ?? "", role: "super_admin", site: null });
  const token = getToken();
  const key = `${token}|${chosen}`;
  if (!cachedMe || cachedMe.token !== key) {
    const role: Role = superAdmin ? "super_admin" : "site_admin";
    const request = apiFetch<Omit<Me, "role">>("/me").then((me): Me => ({ ...me, role }));
    const entry = { token: key, request };
    cachedMe = entry;
    request.catch(() => {
      if (cachedMe === entry) cachedMe = null; // a failure is never cached
    });
  }
  return cachedMe.request;
}

// ---- The super admin pages use the main Weartech API as it is (/api/...): it needs the x-api-key, so, unlike the analyzer
// routes above, this key is in the public bundle. Anyone who opens the site can read it.
const MAIN_API_URL = `${new URL(API_URL).origin}/api`;
export const API_KEY = process.env.NEXT_PUBLIC_API_KEY ?? "";

// Required by the main API's admin routes; the app's own phone entry, so it never clashes with a real device.
export const PHONE = { brand: "Web", model: "Alert Analyzer", deviceToken: "web", udid: "alert-analyzer-web", phoneType: "WEB", version: "1.0" };

/** POST to the main API as the signed-in super admin. Answers its `data`. 401 ends the session; `null` data for an empty 404 is up to the caller (ApiError 404). */
export async function mainFetch<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const token = getToken();
  if (!token) throw new SessionError();
  if (!API_KEY) throw new Error("NEXT_PUBLIC_API_KEY is not set: rebuild with it in the environment.");

  const res = await fetch(`${MAIN_API_URL}${path}`, {
    method: "POST",
    headers: { "x-api-key": API_KEY, "x-access-token": token, "content-type": "application/json", "ngrok-skip-browser-warning": "true" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 401) {
    clearToken();
    throw new SessionError();
  }
  const answer = (await res.json().catch(() => null)) as { message?: unknown; data?: T } | null;
  if (!res.ok) throw new ApiError(res.status, typeof answer?.message === "string" ? answer.message : `Request failed (${res.status})`);
  return answer?.data as T;
}

/** A 404 from a list route means there is nothing in it. */
const orEmpty = async <T>(request: Promise<T[]>): Promise<T[]> => request.catch((e: unknown) => (e instanceof ApiError && e.status === 404 ? [] : Promise.reject(e)));

/** A site as its card shows it. */
export interface SiteCard {
  id: string;
  name: string | null;
  email: string | null;
  address: string | null;
  type: string | null;
  contact: string | null;
}

interface SiteDoc {
  _id: string;
  name?: string;
  email?: string;
  address?: string;
  type?: string;
  contact?: string;
  isActive?: boolean;
}
const toSite = (d: SiteDoc): SiteCard => ({ id: d._id, name: d.name ?? null, email: d.email ?? null, address: d.address ?? null, type: d.type ?? null, contact: d.contact ?? null });
const byName = (a: { name: string | null }, b: { name: string | null }) => (a.name ?? "").localeCompare(b.name ?? "");

/** What the new-site form sends. */
export interface NewSite {
  name: string;
  email: string;
  address: string;
  contact: string;
  type: string;
}

/** Every active site, by name (the first 100). Super admin only. */
export const getSites = async () => ({
  sites: (await orEmpty(mainFetch<SiteDoc[]>("/enterprise/get-sites", { role: "weartech_super_admin", limit: 100 }))).map(toSite).sort(byName),
});

/** Creates a site. ApiError 400 carries the API's message (a field is wrong, or the email is taken). */
export const createSite = async (site: NewSite) => toSite(await mainFetch<SiteDoc>("/admin/create-site", { ...site, phoneConfiguration: PHONE }));

/** An organization as its card shows it. */
export interface OrganizationCard {
  id: string;
  name: string | null;
  siteCount: number;
}

interface OrganizationDoc {
  _id: string;
  name?: string;
  sites?: unknown[];
}
const toOrganization = (d: OrganizationDoc): OrganizationCard => ({ id: d._id, name: d.name ?? null, siteCount: d.sites?.length ?? 0 });

/**
 * Every active organization, by name. The list route's `sites` also holds ids of inactive or deleted sites, so with
 * `countSites` each count comes from the organization's details, the same sites its page shows.
 */
export const getOrganizations = async (countSites = true) => {
  const organizations = (await orEmpty(mainFetch<OrganizationDoc[]>("/admin/get-organization-list", { phoneConfiguration: PHONE }))).map(toOrganization).sort(byName);
  if (!countSites) return { organizations };
  // ponytail: one request per organization; have the list route count active sites if there get to be many.
  return { organizations: await Promise.all(organizations.map(async (o) => ({ ...o, siteCount: (await getOrganizationSites(o.id)).sites.length }))) };
};

/** An organization and the active sites it holds. ApiError 404 (or 400 for a malformed id) when it does not exist. */
export async function getOrganizationSites(id: string) {
  const org = await mainFetch<OrganizationDoc & { siteDetails?: SiteDoc[] }>("/admin/get-organization-details", { organizationId: id, phoneConfiguration: PHONE });
  return { organization: { id: org._id, name: org.name ?? null }, sites: (org.siteDetails ?? []).filter((d) => d.isActive !== false).map(toSite).sort(byName) };
}

/** Creates an empty organization. ApiError 400 carries the API's message (e.g. the name is taken). */
export const createOrganization = async (name: string) => toOrganization(await mainFetch<OrganizationDoc>("/admin/create-organization", { organizationName: name, phoneConfiguration: PHONE }));

/** Puts an existing site under an organization. */
export const addSiteToOrganization = (organizationId: string, siteId: string) => mainFetch("/admin/add-new-site", { organizationId, siteId, phoneConfiguration: PHONE });

/** One alert with its analysis. 404 (ApiError) when it does not exist or belongs to another site. */
export const getAlert = (id: string) => apiFetch<AlertDetail>(`/alerts/${encodeURIComponent(id)}`);

/** Alerts for the admin's site. `date`/`time`/`from`/`to` are read in `tz` (an IANA zone, e.g. "UTC"), else the site's zone; `time` narrows to +/-15 minutes. */
export function searchAlerts(params: { email?: string; date?: string; time?: string; from?: string; to?: string; tz?: string }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  return apiFetch<SearchResponse>(`/alerts?${query}`);
}

/** Every resident at the admin's site, with last location and raised alerts. */
export const getResidents = () => apiFetch<{ count: number; residents: ResidentStatus[] }>("/residents");

export interface FallProfile {
  softFallProbability: number | null;
  hardFallProbability: number | null;
}

/** The admin's own site and its settings (read-only). A value the site has not set is null. */
export interface SiteSettings {
  site: { id: string; name: string | null; timeZone: string };
  settings: {
    timeDifferenceThreshold: number | null;
    batteryThreshold: number | null;
    firstPacketDetection: boolean | null;
    deviceSwitching: number | null;
    acknowledgeWaitTime: number | null;
    distanceThreshold: number | null;
    hdopThreshold: number | null;
    hdopUpperThreshold: number | null;
    timeZone: string | null;
    /** isDefault: the site has not set a window, so the default one applies. */
    nightWindow: { startTime: string; endTime: string; isDefault: boolean };
    showBatteryAlert: boolean | null;
    fallProfiles: { high: FallProfile; medium: FallProfile; low: FallProfile };
  };
}

export const getSiteSettings = () => apiFetch<SiteSettings>("/site-settings");

/** POST JSON to a protected API route as the signed-in admin. Same session and error rules as apiFetch. Browser only. */
export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const token = getToken();
  if (!token) throw new SessionError();

  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "x-access-token": token, ...siteHeader(), "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) {
    clearToken();
    throw new SessionError();
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: unknown } | null;
    throw new ApiError(res.status, typeof err?.message === "string" ? err.message : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** The body of a settings update: any subset of the settings. */
export type SiteSettingsChanges = {
  [K in Exclude<keyof SiteSettings["settings"], "nightWindow" | "fallProfiles">]?: NonNullable<SiteSettings["settings"][K]>;
} & {
  nightWindow?: { startTime: string; endTime: string };
  fallProfiles?: { [R in "high" | "medium" | "low"]?: Partial<{ softFallProbability: number; hardFallProbability: number }> };
};

/** Changes the given site settings (only the fields sent) and returns the settings as they are now. */
export const saveSiteSettings = (changes: SiteSettingsChanges) => apiPost<SiteSettings>("/site-settings", changes);

/** Fired when the site's /me answer is out of date (e.g. its time zone was changed), so what shows it can load it again. */
export const ME_CHANGED = "analyzer:me-changed";

/** Forget the cached /me answer, and tell the header (already on screen) to load the new one, so no page reload is needed. */
export function clearMeCache() {
  cachedMe = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ME_CHANGED));
}

// ---- People of a site: residents, caregivers and devices, through the main API as it is. A site admin and a super admin
// use the same routes; a super admin's site is the one they chose, a site admin's is their own.

async function currentSiteId(): Promise<string> {
  const id = getRole() === "super_admin" ? getSite()?.id : (await getMe()).site?.id;
  if (!id) throw new ApiError(400, "Choose a site first");
  return id;
}

export interface Device {
  deviceId: string;
  name: string | null;
  active: boolean;
}
export interface Caregiver {
  id: string;
  email: string;
  name: string;
}
export interface Resident extends Caregiver {
  room: string | null;
  fallProfile: string | null;
  devices: Device[];
}

interface UserDoc {
  _id: string;
  weartechUserId?: string;
  firstname?: string;
  lastname?: string;
  roomNo?: string;
  fallProfile?: string;
  deviceList?: { deviceId: string; deviceName?: string; isActive?: boolean }[];
}
const toCaregiver = (d: UserDoc): Caregiver => ({ id: d._id, email: d.weartechUserId ?? "", name: [d.firstname, d.lastname].filter(Boolean).join(" ") || d.weartechUserId || "Unnamed" });
const toResident = (d: UserDoc): Resident => ({
  ...toCaregiver(d),
  room: d.roomNo || null,
  fallProfile: d.fallProfile ?? null,
  devices: (d.deviceList ?? []).map((v) => ({ deviceId: v.deviceId, name: v.deviceName || null, active: v.isActive === true })),
});

/** The residents and caregivers of the site being worked in. A site with no residents has an empty list (the API answers 404). */
export async function getPeople() {
  const siteId = await currentSiteId();
  const [staff, residents] = await Promise.all([
    mainFetch<{ caregivers?: UserDoc[] }>("/admin/fetch-staff-list", { siteId, phoneConfiguration: PHONE }),
    orEmpty(mainFetch<UserDoc[]>("/admin/fetch-resident-list", { siteId, phoneConfiguration: PHONE })),
  ]);
  return { caregivers: (staff?.caregivers ?? []).map(toCaregiver), residents: residents.map(toResident) };
}

/** POST a form with a photo to a main API route that needs only the key. Registering answers 200 with Code "2" when it refuses (e.g. the email is taken). */
async function mainForm(path: string, fields: Record<string, unknown>, photo: File, headers: Record<string, string> = {}) {
  if (!API_KEY) throw new Error("NEXT_PUBLIC_API_KEY is not set: rebuild with it in the environment.");
  const body = new FormData();
  // Joi does not turn a JSON string into an object, but multer builds one from bracket names: phoneConfiguration[brand].
  const add = (name: string, value: unknown) => {
    if (value !== null && typeof value === "object") for (const [k, v] of Object.entries(value)) add(`${name}[${k}]`, v);
    else body.set(name, String(value ?? ""));
  };
  for (const [key, value] of Object.entries(fields)) add(key, value);
  body.set("profileImage", photo);
  const res = await fetch(`${MAIN_API_URL}${path}`, { method: "POST", headers: { "x-api-key": API_KEY, "ngrok-skip-browser-warning": "true", ...headers }, body, cache: "no-store" });
  const answer = (await res.json().catch(() => null)) as { Code?: unknown; message?: unknown } | null;
  if (!res.ok || answer?.Code !== "0") throw new ApiError(res.ok ? 400 : res.status, typeof answer?.message === "string" ? answer.message : `Request failed (${res.status})`);
}

/** What both new-person forms send. `dob` is MM-DD-YYYY. */
export interface NewPerson {
  email: string;
  password: string;
  firstname: string;
  lastname: string;
  contact: string;
  emergencyContact: string;
  dob: string;
  photo: File;
}

const person = (p: NewPerson) => ({
  email: p.email,
  password: p.password,
  firstname: p.firstname,
  lastname: p.lastname,
  contact: p.contact,
  emergencyContact: p.emergencyContact,
  dob: p.dob,
  userSubscription: "DETECT",
  phoneConfiguration: PHONE,
});

/** Registers a caregiver, then adds them to the site. */
export async function addCaregiver(p: NewPerson) {
  const siteId = await currentSiteId();
  const workSchedule = { startTime: "", endTime: "", days: "" };
  await mainForm("/admin/register", { ...person(p), userClass: "CAREGIVER", workSchedule, jobDescription: "", department: "" }, p.photo);
  await mainFetch("/admin/add-caregiver", { siteId, caregiverUserId: p.email.toLowerCase(), phoneConfiguration: PHONE });
}

/** Registers a resident through v3, which also puts them on the site under the caregiver and gives them their first device. v3 wants the admin's own token as `x-admin-token`. `deviceId` is 8 digits and must be new. */
export async function addResident(p: NewPerson & { fallProfile: string; caregiverId: string; deviceId: string; baseLatitude: string; baseLongitude: string }) {
  const siteId = await currentSiteId();
  const token = getToken();
  if (!token) throw new SessionError();
  const baseLocation = { baseLatitude: p.baseLatitude, baseLongitude: p.baseLongitude };
  await mainForm("/v3/auth/register", { ...person(p), userClass: "RESIDENT", siteId, caregiverId: p.caregiverId, deviceId: p.deviceId, fallProfile: p.fallProfile, baseLocation }, p.photo, { "x-admin-token": token });
}

/** Adds a device to a resident. `deviceId` is 8 digits. */
export const addDevice = (residentId: string, device: { deviceId: string; deviceName: string }) =>
  mainFetch("/v3/device/add-device", { userId: residentId, device: { ...device, deviceMacId: "" }, phoneConfiguration: PHONE });
