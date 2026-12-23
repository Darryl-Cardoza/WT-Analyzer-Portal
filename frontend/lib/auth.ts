import { API_KEY, API_URL, PHONE } from "./api";
import { clearToken, setToken } from "./session";
import type { Role } from "./session";

/** `role` is set on success: it decides which page the user lands on. */
export type LoginResult = { error?: string; role?: Role };

const MESSAGES: Record<number, string> = {
  400: "Enter your user ID and password.",
  401: "Incorrect user ID or password.",
  403: "This account is not a site admin.",
  429: "Too many failed attempts. Try again in 15 minutes.",
};
const GENERIC = "Something went wrong. Please try again.";

const SUPER_ADMIN_CLASS = "WEARTECH_SUPER_ADMIN";
const SUPER_ADMIN_LIFETIME_SECONDS = 12 * 3600; // same as the analyzer's own tokens; the API still decides when a token stops working

/**
 * A WearTech super admin is not a site admin, so the analyzer login answers 403 for them. They sign in through the main
 * API's own login instead (it needs the x-api-key), and only that userClass gets in.
 */
async function loginSuperAdmin(id: string, password: string): Promise<LoginResult> {
  const notAdmin = { error: MESSAGES[403] };
  if (!API_KEY) return notAdmin; // the main API cannot be called without its key
  let res: Response;
  try {
    res = await fetch(`${new URL(API_URL).origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY },
      body: JSON.stringify({ weartechUserId: id, password, phoneConfiguration: PHONE }),
      cache: "no-store",
    });
  } catch {
    return { error: "Cannot reach the server. Please try again shortly." };
  }
  if (!res.ok) return notAdmin; // the analyzer login already accepted these credentials: whatever this is, they are not a usable admin
  const body = (await res.json().catch(() => null)) as { data?: { token?: unknown; userClass?: unknown; weartechUserId?: unknown } } | null;
  const data = body?.data;
  if (data?.userClass !== SUPER_ADMIN_CLASS) return notAdmin;
  if (typeof data.token !== "string" || !data.token) return { error: GENERIC };
  if (!setToken(data.token, SUPER_ADMIN_LIFETIME_SECONDS, "super_admin", typeof data.weartechUserId === "string" ? data.weartechUserId : id)) {
    return { error: "Your browser would not store the sign-in. Allow site data for this page and try again." };
  }
  return { role: "super_admin" };
}

/** Signs in against the analyzer API from the browser and keeps the token for its lifetime. Never throws: failures come back as a message. */
export async function login(weartechUserId: string, password: string): Promise<LoginResult> {
  const id = weartechUserId.trim();
  if (!id || !password) return { error: MESSAGES[400] };

  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ weartechUserId: id, password }), // the password is sent as typed, not trimmed
      cache: "no-store",
    });
  } catch {
    return { error: "Cannot reach the server. Please try again shortly." };
  }
  if (res.status === 403) return loginSuperAdmin(id, password); // right password, not a site admin: maybe a super admin
  if (!res.ok) return { error: MESSAGES[res.status] ?? GENERIC };

  // A 200 that is not a sign-in answer (e.g. the URL points at a web page) must not count as signed in.
  const body = (await res.json().catch(() => null)) as { accessToken?: unknown; expiresInSeconds?: unknown } | null;
  if (typeof body?.accessToken !== "string" || !body.accessToken || typeof body.expiresInSeconds !== "number") return { error: GENERIC };

  if (!setToken(body.accessToken, body.expiresInSeconds)) {
    return { error: "Your browser would not store the sign-in. Allow site data for this page and try again." };
  }
  return { role: "site_admin" };
}

export function logout() {
  clearToken();
}
