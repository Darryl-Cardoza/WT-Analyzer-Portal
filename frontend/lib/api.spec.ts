import { beforeEach, describe, expect, it, vi } from "vitest";

// The main API's key is read once, when lib/api loads.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_KEY = "test-key";
});
vi.mock("./session", () => ({ getToken: vi.fn(), clearToken: vi.fn(), getRole: vi.fn(() => "site_admin"), getUser: vi.fn(() => null), getSite: vi.fn(() => null) }));

import { API_URL, ApiError, PHONE, SessionError, addCaregiver, addDevice, addResident, addSiteToOrganization, apiFetch, apiPost, createOrganization, createSite, getAlert, getMe, getOrganizationSites, getOrganizations, getPeople, getSites, searchAlerts } from "./api";
import { clearToken, getRole, getSite, getToken, getUser } from "./session";

const fetchMock = vi.fn();
const reply = (status: number, body: unknown, jsonFails = false) =>
  fetchMock.mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    json: jsonFails ? async () => { throw new SyntaxError("bad json"); } : async () => body,
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(getToken).mockReturnValue("tok");
  vi.mocked(getRole).mockReturnValue("site_admin");
});

describe("apiFetch", () => {
  it("sends the token (and no API key), never caches, and returns the JSON", async () => {
    reply(200, { hello: "world" });
    await expect(apiFetch("/x")).resolves.toEqual({ hello: "world" });
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/x`, { headers: { "x-access-token": "tok", "ngrok-skip-browser-warning": "true" }, cache: "no-store" });
  });

  it("rejects with a SessionError, without calling the API, when there is no token", async () => {
    vi.mocked(getToken).mockReturnValue(null);
    await expect(apiFetch("/x")).rejects.toBeInstanceOf(SessionError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403])("a %i clears the session and rejects with a SessionError", async (status) => {
    reply(status, {});
    await expect(apiFetch("/x")).rejects.toBeInstanceOf(SessionError);
    expect(clearToken).toHaveBeenCalledTimes(1);
  });

  it("keeps the session for other errors and throws an ApiError with the API's message", async () => {
    reply(404, { message: "Alert not found" });
    const err = await apiFetch("/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, message: "Alert not found" });
    expect(clearToken).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the body is not JSON or has no string message", async () => {
    reply(500, null, true);
    expect(await apiFetch("/x").catch((e) => e)).toMatchObject({ status: 500, message: "Request failed (500)" });
    reply(400, { message: ["array", "of", "errors"] });
    expect(await apiFetch("/x").catch((e) => e)).toMatchObject({ status: 400, message: "Request failed (400)" });
    reply(502, null);
    expect(await apiFetch("/x").catch((e) => e)).toMatchObject({ status: 502, message: "Request failed (502)" });
  });

  it("lets a network failure (offline, CORS) through as it is, keeping the session", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(apiFetch("/x")).rejects.toThrow("Failed to fetch");
    expect(clearToken).not.toHaveBeenCalled();
  });
});

describe("endpoint helpers", () => {
  it("getMe calls /me", async () => {
    vi.mocked(getToken).mockReturnValue("tok-me");
    reply(200, { weartechUserId: "a" });
    await getMe();
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/me`);
  });

  it("getMe gives a super admin who they are without calling the API (/me is for site admins)", async () => {
    vi.mocked(getRole).mockReturnValue("super_admin");
    vi.mocked(getUser).mockReturnValue("root@weartech.com");
    await expect(getMe()).resolves.toEqual({ weartechUserId: "root@weartech.com", role: "super_admin", site: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a super admin with a chosen site loads /me for it and sends x-site-id (a site admin never does)", async () => {
    vi.mocked(getRole).mockReturnValue("super_admin");
    vi.mocked(getSite).mockReturnValue({ id: "s9", name: "Gordon Manor" });
    reply(200, { weartechUserId: "root@weartech.com", site: { id: "s9", name: "Gordon Manor", timeZone: "Asia/Kolkata" } });
    await expect(getMe()).resolves.toMatchObject({ role: "super_admin", site: { id: "s9" } });
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ "x-site-id": "s9" });
    vi.mocked(getRole).mockReturnValue("site_admin");
    reply(200, {});
    await apiFetch("/x");
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty("x-site-id");
  });
});

describe("main API helpers (the super admin pages)", () => {
  const MAIN = `${new URL(API_URL).origin}/api`;
  const headers = { "x-api-key": "test-key", "x-access-token": "tok", "content-type": "application/json", "ngrok-skip-browser-warning": "true" };
  const call = (n = 0) => ({ url: fetchMock.mock.calls[n][0], init: fetchMock.mock.calls[n][1], body: JSON.parse(fetchMock.mock.calls[n][1].body) });

  it("getSites asks the enterprise list as a WearTech super admin and returns cards by name", async () => {
    reply(200, { data: [{ _id: "2", name: "Zed", type: "ASSISTED" }, { _id: "1", name: "Alpha", email: "a@x.org", address: "1 Rd", contact: "555", type: "INDEPENDENT", caregivers: ["secret"] }] });
    const { sites } = await getSites();
    const { url, init, body } = call();
    expect(url).toBe(`${MAIN}/enterprise/get-sites`);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual(headers);
    expect(body).toEqual({ role: "weartech_super_admin", limit: 100 });
    expect(sites).toEqual([
      { id: "1", name: "Alpha", email: "a@x.org", address: "1 Rd", type: "INDEPENDENT", contact: "555" },
      { id: "2", name: "Zed", email: null, address: null, type: "ASSISTED", contact: null },
    ]);
  });

  it("a 404 from a list route means an empty list, and keeps the session", async () => {
    reply(404, { message: "No sites" });
    await expect(getSites()).resolves.toEqual({ sites: [] });
    await expect(getOrganizations()).resolves.toEqual({ organizations: [] });
    expect(clearToken).not.toHaveBeenCalled();
  });

  it("createSite posts the fields with this app's phone entry and returns the new card", async () => {
    reply(200, { data: { _id: "s1", name: "Oak Manor", email: "o@m.org" } });
    const site = { name: "Oak Manor", email: "o@m.org", address: "4 Main Rd", contact: "555", type: "ASSISTED" };
    await expect(createSite(site)).resolves.toMatchObject({ id: "s1", name: "Oak Manor" });
    expect(call().url).toBe(`${MAIN}/admin/create-site`);
    expect(call().body).toEqual({ ...site, phoneConfiguration: PHONE });
  });

  it("addSiteToOrganization posts both ids with this app's phone entry", async () => {
    reply(200, { data: {} });
    await addSiteToOrganization("o1", "s1");
    expect(call().url).toBe(`${MAIN}/admin/add-new-site`);
    expect(call().body).toEqual({ organizationId: "o1", siteId: "s1", phoneConfiguration: PHONE });
  });

  it("createSite surfaces the API's message and keeps the session (the email is taken)", async () => {
    reply(400, { Code: 400, message: "Site already exists" });
    const err = await createSite({ name: "a", email: "a@b.c", address: "a", contact: "a", type: "ASSISTED" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, message: "Site already exists" });
    expect(clearToken).not.toHaveBeenCalled();
  });

  it("a 401 (or a wrong key) ends the session", async () => {
    reply(401, {});
    await expect(getSites()).rejects.toBeInstanceOf(SessionError);
    expect(clearToken).toHaveBeenCalledTimes(1);
  });

  it("no token: SessionError without calling the API", async () => {
    vi.mocked(getToken).mockReturnValue(null);
    await expect(getOrganizations()).rejects.toBeInstanceOf(SessionError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("getOrganizations counts each organization's active sites, not the ids on the list, by name", async () => {
    const list = [{ _id: "o2", name: "Zed Org", sites: ["a", "gone"] }, { _id: "o1", name: "Alpha Org" }];
    fetchMock.mockImplementation(async (url: string, init: { body: string }) => {
      const siteDetails = JSON.parse(init.body).organizationId === "o2" ? [{ _id: "a" }, { _id: "b", isActive: false }] : [];
      return { status: 200, ok: true, json: async () => ({ data: url.endsWith("list") ? list : { _id: "x", siteDetails } }) };
    });
    await expect(getOrganizations()).resolves.toEqual({
      organizations: [{ id: "o1", name: "Alpha Org", siteCount: 0 }, { id: "o2", name: "Zed Org", siteCount: 1 }],
    });
    expect(call().url).toBe(`${MAIN}/admin/get-organization-list`);
    expect(call().body).toEqual({ phoneConfiguration: PHONE });
  });

  it("getOrganizations(false) asks for the list only", async () => {
    reply(200, { data: [{ _id: "o1", name: "Alpha Org" }] });
    await getOrganizations(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("createOrganization sends organizationName and returns the new card", async () => {
    reply(200, { data: { _id: "o1", name: "Oak", sites: [] } });
    await expect(createOrganization("Oak")).resolves.toEqual({ id: "o1", name: "Oak", siteCount: 0 });
    expect(call().url).toBe(`${MAIN}/admin/create-organization`);
    expect(call().body).toEqual({ organizationName: "Oak", phoneConfiguration: PHONE });
  });

  it("getOrganizationSites keeps only the active sites, as cards by name", async () => {
    reply(200, { data: { _id: "o1", name: "Eskaton", siteDetails: [{ _id: "s2", name: "Zed" }, { _id: "s3", name: "Gone", isActive: false }, { _id: "s1", name: "Alpha", isActive: true }] } });
    const result = await getOrganizationSites("o1");
    expect(call().url).toBe(`${MAIN}/admin/get-organization-details`);
    expect(call().body).toEqual({ organizationId: "o1", phoneConfiguration: PHONE });
    expect(result.organization).toEqual({ id: "o1", name: "Eskaton" });
    expect(result.sites.map((s) => s.name)).toEqual(["Alpha", "Zed"]);
  });

  it("getOrganizationSites passes a 404 on (the page shows not found)", async () => {
    reply(404, { message: "Organization not found" });
    await expect(getOrganizationSites("o9")).rejects.toMatchObject({ status: 404 });
  });

  it("says so when the build has no API key", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_API_KEY", "");
    const fresh = await import("./api");
    await expect(fresh.getSites()).rejects.toThrow("NEXT_PUBLIC_API_KEY is not set");
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});

describe("analyzer helpers", () => {
  it("getAlert URL-encodes the id", async () => {
    reply(200, {});
    await getAlert("a/b c");
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/alerts/a%2Fb%20c`);
  });

  it("searchAlerts sends only the filters that are set", async () => {
    reply(200, { alerts: [] });
    await searchAlerts({ email: "a@b.c", date: "2026-11-11", time: "", from: undefined, to: "2026-11-12T00:00" });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname.endsWith("/alerts")).toBe(true);
    expect(Object.fromEntries(url.searchParams)).toEqual({ email: "a@b.c", date: "2026-11-11", to: "2026-11-12T00:00" });
  });

  it("searchAlerts with no filters asks for /alerts with an empty query", async () => {
    reply(200, { alerts: [] });
    await searchAlerts({});
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/alerts?`);
  });
});

// Each test uses its own token: the cache is keyed by token, so tests do not leak into each other.
describe("getMe cache", () => {
  const as = (token: string | null) => vi.mocked(getToken).mockReturnValue(token);

  it("asks the API once per token", async () => {
    as("cache-1");
    reply(200, { weartechUserId: "a" });
    expect(await getMe()).toEqual({ weartechUserId: "a", role: "site_admin" });
    expect(await getMe()).toEqual({ weartechUserId: "a", role: "site_admin" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shares one request between simultaneous callers", async () => {
    as("cache-2");
    reply(200, { weartechUserId: "b" });
    await Promise.all([getMe(), getMe(), getMe()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks again for a different token: a new sign-in is never served the previous user", async () => {
    as("cache-3a");
    reply(200, { weartechUserId: "first" });
    expect(await getMe()).toEqual({ weartechUserId: "first", role: "site_admin" });
    as("cache-3b");
    reply(200, { weartechUserId: "second" });
    expect(await getMe()).toEqual({ weartechUserId: "second", role: "site_admin" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failure", async () => {
    as("cache-4");
    reply(500, { message: "boom" });
    await expect(getMe()).rejects.toBeInstanceOf(ApiError);
    reply(200, { weartechUserId: "ok" });
    expect(await getMe()).toEqual({ weartechUserId: "ok", role: "site_admin" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects with a SessionError when there is no token", async () => {
    as(null);
    await expect(getMe()).rejects.toBeInstanceOf(SessionError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("apiPost", () => {
  it("posts JSON with the token, never caches, and returns the JSON", async () => {
    reply(200, { ok: true });
    await expect(apiPost("/x", { a: 1 })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/x`, {
      method: "POST",
      headers: { "x-access-token": "tok", "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
      body: JSON.stringify({ a: 1 }),
      cache: "no-store",
    });
  });
  it("needs a session, ends it on 401/403, and keeps the API's message for other errors", async () => {
    vi.mocked(getToken).mockReturnValue(null);
    await expect(apiPost("/x", {})).rejects.toBeInstanceOf(SessionError);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.mocked(getToken).mockReturnValue("tok");
    reply(403, {});
    await expect(apiPost("/x", {})).rejects.toBeInstanceOf(SessionError);
    expect(clearToken).toHaveBeenCalledTimes(1);
    reply(400, { message: "batteryThreshold must be a number" });
    expect(await apiPost("/x", {}).catch((e) => e)).toMatchObject({ status: 400, message: "batteryThreshold must be a number" });
  });
});

describe("people of a site", () => {
  const MAIN = `${new URL(API_URL).origin}/api`;
  const urls = () => fetchMock.mock.calls.map((c) => String(c[0]).replace(MAIN, ""));
  const photo = new File(["x"], "me.png", { type: "image/png" });
  const person = { email: "A@B.org", password: "Pw-1234x", firstname: "Ann", lastname: "Lee", contact: "555", emergencyContact: "556", dob: "01-02-1950", photo };
  beforeEach(() => {
    vi.mocked(getRole).mockReturnValue("super_admin");
    vi.mocked(getSite).mockReturnValue({ id: "s9", name: "Gordon Manor" });
  });

  it("getPeople reads both lists for the chosen site and treats no residents (404) as empty", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("fetch-staff-list")
        ? { status: 200, ok: true, json: async () => ({ data: { caregivers: [{ _id: "c1", weartechUserId: "cg@x.org", firstname: "Cy", lastname: "Gee" }] } }) }
        : { status: 404, ok: false, json: async () => ({ message: "No resident found" }) },
    );
    await expect(getPeople()).resolves.toEqual({ caregivers: [{ id: "c1", email: "cg@x.org", name: "Cy Gee" }], residents: [] });
    expect(urls().sort()).toEqual(["/admin/fetch-resident-list", "/admin/fetch-staff-list"]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ siteId: "s9" });
  });

  it("getPeople maps residents with their devices", async () => {
    fetchMock.mockImplementation(async (url: string) => ({
      status: 200,
      ok: true,
      json: async () => ({ data: url.endsWith("fetch-staff-list") ? { caregivers: [] } : [{ _id: "r1", weartechUserId: "r@x.org", firstname: "Rae", roomNo: "12", fallProfile: "high", deviceList: [{ deviceId: "12345678", deviceName: "Watch", isActive: true }] }] }),
    }));
    const { residents } = await getPeople();
    expect(residents).toEqual([{ id: "r1", email: "r@x.org", name: "Rae", room: "12", fallProfile: "high", devices: [{ deviceId: "12345678", name: "Watch", active: true }] }]);
  });

  it("asks a super admin with no site to choose one", async () => {
    vi.mocked(getSite).mockReturnValue(null);
    await expect(getPeople()).rejects.toMatchObject({ status: 400, message: "Choose a site first" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("addCaregiver registers (key only, no token), then adds them to the site by lower-case email", async () => {
    reply(200, { Code: "0", data: {} });
    await addCaregiver(person);
    expect(urls()).toEqual(["/admin/register", "/admin/add-caregiver"]);
    const first = fetchMock.mock.calls[0][1];
    expect(first.headers).not.toHaveProperty("x-access-token");
    expect(first.body.get("userClass")).toBe("CAREGIVER");
    expect(first.body.get("profileImage")).toBeInstanceOf(File);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ siteId: "s9", caregiverUserId: "a@b.org" });
  });

  it("addResident registers through v3 with the admin token, and makes no second call", async () => {
    reply(200, { Code: "0", data: {} });
    await addResident({ ...person, fallProfile: "low", caregiverId: "c1", deviceId: "12345678", baseLatitude: "40.5", baseLongitude: "-74.1" });
    expect(urls()).toEqual(["/v3/auth/register"]);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["x-admin-token"]).toBe("tok");
    const form = init.body;
    for (const [name, value] of Object.entries({ userClass: "RESIDENT", siteId: "s9", caregiverId: "c1", deviceId: "12345678", fallProfile: "low", "baseLocation[baseLatitude]": "40.5", "baseLocation[baseLongitude]": "-74.1", "phoneConfiguration[brand]": PHONE.brand })) expect(form.get(name)).toBe(value);
    // Nested values go out as bracket names, which is how multer builds objects (a JSON string fails the API's validation).
    expect(form.has("baseLocation")).toBe(false);
    expect(form.has("profileColor")).toBe(false);
  });

  it("a refused registration (200 with another Code, e.g. the email is taken) is an error and nothing is added to the site", async () => {
    reply(200, { Code: "2", message: "User already exists" });
    await expect(addCaregiver(person)).rejects.toMatchObject({ status: 400, message: "User already exists" });
    expect(urls()).toEqual(["/admin/register"]);
  });

  it("addDevice targets the resident", async () => {
    reply(200, { data: {} });
    await addDevice("r1", { deviceId: "12345678", deviceName: "Watch" });
    expect(urls()).toEqual(["/v3/device/add-device"]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ userId: "r1", device: { deviceId: "12345678", deviceName: "Watch" } });
  });
});
