"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getRole, getSite, getToken } from "@/lib/session";

/**
 * Keeps visitors without a session out of the signed-in pages, and sends each role to its own pages: a super admin
 * to /sites until they choose a site (the site pages need one), a site admin away from /sites.
 * The check runs in the browser (the session is in sessionStorage), so the prerendered HTML holds only an empty
 * placeholder, never any page content. This only decides where to send people: the API still verifies the token
 * and the role on every call.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { replace } = useRouter();
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    // The session lives in the browser, so it can only be read after the page has loaded.
    if (!getToken()) {
      replace("/login");
      return;
    }
    const superAdmin = getRole() === "super_admin";
    const onAdminPage = /^\/(sites|organizations?)(\/|$)/.test(pathname);
    // A super admin may open any page, but the site pages need a chosen site first.
    const redirect = superAdmin ? (!onAdminPage && !getSite() ? "/sites" : null) : onAdminPage ? "/alerts" : null;
    if (redirect) replace(redirect);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    else setSignedIn(true);
  }, [replace, pathname]);

  return signedIn ? children : <div aria-busy="true" className="min-h-screen border-t-4 border-accent" />;
}
