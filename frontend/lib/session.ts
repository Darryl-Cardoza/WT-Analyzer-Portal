// This is a static app: there is no server to hold an httpOnly cookie, so the access token lives in sessionStorage.
// Page scripts can read it (the Content-Security-Policy is the defence), but it is per tab and gone when the tab closes.
// Browser only: call these from event handlers and effects. Where storage is missing (prerender) or blocked, there is no session.
export const SESSION_KEY = "analyzer_session";

/** A site admin works inside one site; a WearTech super admin manages every site. Only decides what the UI shows: the API checks the real role on every call. */
export type Role = "super_admin" | "site_admin";

/** The role the API reported at sign-in. Anything else counts as a site admin (the one with fewer pages). */
export function getRole(): Role {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null") as { role?: unknown } | null;
    if (s?.role === "super_admin") return "super_admin";
  } catch {
    // storage blocked, or not JSON
  }
  return "site_admin";
}

/** Who signed in. A super admin has no /me to ask (that route is for site admins), so the header reads it from here. */
export function getUser(): string | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null") as { user?: unknown } | null;
    if (typeof s?.user === "string" && s.user) return s.user;
  } catch {
    // storage blocked, or not JSON
  }
  return null;
}

export function getToken(): string | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown } | null;
    if (typeof s?.token === "string" && s.token && typeof s.expiresAt === "number" && Date.now() < s.expiresAt) return s.token;
    sessionStorage.removeItem(SESSION_KEY); // expired, or not ours
  } catch {
    // storage blocked, or not JSON: no session
  }
  return null;
}

/** False when the browser refused to store it (the caller should say so instead of bouncing back to the login page). */
export function setToken(token: string, maxAgeSeconds: number, role: Role = "site_admin", user?: string): boolean {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token, expiresAt: Date.now() + maxAgeSeconds * 1000, role, user }));
    return true;
  } catch {
    return false;
  }
}

const SITE_KEY = "analyzer_site";

/** The site a super admin is viewing (they have none of their own). Per tab, like the session. */
export function getSite(): { id: string; name: string } | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SITE_KEY) ?? "null") as { id?: unknown; name?: unknown } | null;
    if (typeof s?.id === "string" && s.id) return { id: s.id, name: typeof s.name === "string" ? s.name : "" };
  } catch {
    // storage blocked, or not JSON
  }
  return null;
}

export function setSite(id: string, name: string) {
  try {
    sessionStorage.setItem(SITE_KEY, JSON.stringify({ id, name }));
  } catch {
    // nothing stored: the alert pages send them back to choose again
  }
}

export function clearToken() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SITE_KEY);
  } catch {
    // nothing to clear
  }
}
