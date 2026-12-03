import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_KEY = "test-key"; // the main API's key, read once when lib/api loads
});
vi.mock("./session", () => ({ getToken: vi.fn(), setToken: vi.fn(() => true), clearToken: vi.fn() }));

import { API_URL, PHONE } from "./api";
import { login, logout } from "./auth";
import { clearToken, setToken } from "./session";

const fetchMock = vi.fn();
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(setToken).mockReturnValue(true);
  vi.stubGlobal("fetch", fetchMock);
});

describe("login", () => {
  it.each([
    ["both empty", "", ""],
    ["no password", "a@b.c", ""],
    ["no user id", "", "pw"],
    ["blank user id", "   ", "pw"],
  ])("asks for both fields without calling the API: %s", async (_name, id, pw) => {
    expect(await login(id, pw)).toEqual({ error: "Enter your user ID and password." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the trimmed user id and the password as JSON, uncached, with no API key", async () => {
    fetchMock.mockResolvedValue(ok({ accessToken: "t", expiresInSeconds: 60 }));
    await login("  admin@site.org  ", " pw ");
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ weartechUserId: "admin@site.org", password: " pw " }), // the password is not trimmed
      cache: "no-store",
    });
  });

  it("stores the token for its lifetime and reports the role (a site admin when the API does not say)", async () => {
    fetchMock.mockResolvedValue(ok({ accessToken: "tok", expiresInSeconds: 43200 }));
    expect(await login("admin@site.org", "pw")).toEqual({ role: "site_admin" });
    expect(setToken).toHaveBeenCalledWith("tok", 43200);
  });

  describe("a WearTech super admin (the analyzer login answers 403: not a site admin)", () => {
    const MAIN_LOGIN = `${new URL(API_URL).origin}/api/auth/login`;
    const mainAnswer = (data: unknown) => ok({ Code: 200, data });
    const asSuper = () => fetchMock.mockResolvedValueOnce({ ok: false, status: 403 }).mockResolvedValueOnce(mainAnswer({ token: "main-tok", userClass: "WEARTECH_SUPER_ADMIN", weartechUserId: "root@weartech.com" }));

    it("signs in through the main API's login with the key, and stores the token, role and user", async () => {
      asSuper();
      expect(await login(" root@weartech.com ", "pw")).toEqual({ role: "super_admin" });
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toBe(MAIN_LOGIN);
      expect(init.headers).toEqual({ "content-type": "application/json", "x-api-key": "test-key" });
      expect(JSON.parse(init.body)).toEqual({ weartechUserId: "root@weartech.com", password: "pw", phoneConfiguration: PHONE });
      expect(setToken).toHaveBeenCalledWith("main-tok", 43200, "super_admin", "root@weartech.com");
    });

    it.each([
      ["another userClass", { token: "t", userClass: "CAREGIVER" }],
      ["no userClass", { token: "t" }],
    ])("is not signed in for %s", async (_n, data) => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 }).mockResolvedValueOnce(mainAnswer(data));
      expect(await login("x@y.z", "pw")).toEqual({ error: "This account is not a site admin." });
      expect(setToken).not.toHaveBeenCalled();
    });

    it("is not signed in when the main API refuses, or answers without a token", async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 }).mockResolvedValueOnce({ ok: false, status: 400 });
      expect(await login("x@y.z", "pw")).toEqual({ error: "This account is not a site admin." });
      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 }).mockResolvedValueOnce(mainAnswer({ userClass: "WEARTECH_SUPER_ADMIN" }));
      expect(await login("x@y.z", "pw")).toEqual({ error: "Something went wrong. Please try again." });
      expect(setToken).not.toHaveBeenCalled();
    });

    it("reports an unreachable main API, and a browser that will not store the session", async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 }).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      expect(await login("x@y.z", "pw")).toEqual({ error: "Cannot reach the server. Please try again shortly." });
      asSuper();
      vi.mocked(setToken).mockReturnValue(false);
      expect((await login("x@y.z", "pw")).error).toMatch(/browser/i);
    });
  });

  it.each([
    [400, "Enter your user ID and password."],
    [401, "Incorrect user ID or password."],
    [403, "This account is not a site admin."],
    [429, "Too many failed attempts. Try again in 15 minutes."],
    [500, "Something went wrong. Please try again."],
    [503, "Something went wrong. Please try again."],
  ])("maps a %i answer to a message and stores nothing", async (status, error) => {
    fetchMock.mockResolvedValue({ ok: false, status });
    expect(await login("admin@site.org", "pw")).toEqual({ error });
    expect(setToken).not.toHaveBeenCalled();
  });

  it("reports an unreachable server (offline, or the browser blocked the request)", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await login("admin@site.org", "pw")).toEqual({ error: "Cannot reach the server. Please try again shortly." });
    expect(setToken).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON (e.g. the URL points at a web page)", { ok: true, status: 200, json: async () => { throw new SyntaxError("bad json"); } }],
    ["no token", ok({})],
    ["a token that is not text", ok({ accessToken: 123, expiresInSeconds: 60 })],
    ["no lifetime", ok({ accessToken: "t" })],
  ])("does not sign in on a 200 that is %s", async (_name, reply) => {
    fetchMock.mockResolvedValue(reply);
    expect(await login("admin@site.org", "pw")).toEqual({ error: "Something went wrong. Please try again." });
    expect(setToken).not.toHaveBeenCalled();
  });

  it("says so when the browser refuses to store the session, instead of bouncing back to the login page", async () => {
    fetchMock.mockResolvedValue(ok({ accessToken: "t", expiresInSeconds: 60 }));
    vi.mocked(setToken).mockReturnValue(false);
    const { error } = await login("admin@site.org", "pw");
    expect(error).toMatch(/browser/i);
  });
});

describe("logout", () => {
  it("clears the session", () => {
    logout();
    expect(clearToken).toHaveBeenCalledTimes(1);
  });
});
