"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { getRole, getSite } from "@/lib/session";
import type { Role } from "@/lib/session";
import { Logo } from "./logo";

// What each role can open; add entries here as pages are built.
// `active` also covers the alert detail page (/alert/), which belongs to the Alerts section.
const SITE_PAGES = [
  { href: "/alerts/", label: "Alerts", active: (path: string) => /^\/alerts?(\/|$)/.test(path) },
  { href: "/residents/", label: "Residents", active: (path: string) => /^\/residents(\/|$)/.test(path) },
  { href: "/people/", label: "People", active: (path: string) => /^\/people(\/|$)/.test(path) },
  { href: "/site-settings/", label: "Site Settings", active: (path: string) => /^\/site-settings(\/|$)/.test(path) },
];
const NAV: Record<Role, { href: string; label: string; active: (path: string) => boolean }[]> = {
  site_admin: SITE_PAGES,
  // A super admin's two site pages show the site chosen on the Sites page: they are listed once one is chosen, and not on the Sites / Organizations pages (see SidebarView).
  super_admin: [
    { href: "/sites/", label: "Sites", active: (path) => /^\/sites(\/|$)/.test(path) },
    { href: "/organizations/", label: "Organizations", active: (path) => /^\/organizations?(\/|$)/.test(path) },
    ...SITE_PAGES,
  ],
};

// The role lives in sessionStorage, which the prerender cannot read: it starts as a site admin and corrects itself in the browser.
const subscribe = () => () => undefined;
const useRole = () => useSyncExternalStore(subscribe, getRole, () => "site_admin" as Role);
const useSiteChosen = () => useSyncExternalStore(subscribe, () => getSite() !== null, () => false);

/** Reads the current URL, so the layout wraps it in <Suspense>. */
export function Sidebar() {
  return <SidebarView pathname={usePathname()} role={useRole()} siteChosen={useSiteChosen()} />;
}

/** Same sidebar without the active-link highlight: shown while the URL is not known yet. */
export function SidebarFallback() {
  return <SidebarView pathname="" role={useRole()} siteChosen={useSiteChosen()} />;
}

function SidebarView({ pathname, role, siteChosen }: { pathname: string; role: Role; siteChosen: boolean }) {
  // The site pages show once a site is chosen, but not on the Sites / Organizations pages, which are about every site.
  const onAdminPage = /^\/(sites|organizations?)(\/|$)/.test(pathname);
  const nav = role === "super_admin" && (!siteChosen || onAdminPage) ? NAV.super_admin.filter((item) => !SITE_PAGES.includes(item)) : NAV[role];
  return (
    <>
      {/* Phone: slim top bar instead of the sidebar. A nav, not a header: the site header is the page's only banner. */}
      <nav aria-label="Main" className="flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
        <Logo />
        <div className="flex gap-1">
          {nav.map((item) => (
            <NavLink key={item.href} href={item.href} label={item.label} active={item.active(pathname)} />
          ))}
        </div>
      </nav>

      <aside className="hidden w-56 shrink-0 flex-col border-r border-line bg-white px-3 py-5 md:flex">
        <div className="px-2 pb-6">
          <Logo />
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {nav.map((item) => (
            <NavLink key={item.href} href={item.href} label={item.label} active={item.active(pathname)} />
          ))}
        </nav>
      </aside>
    </>
  );
}

function NavLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
        active ? "bg-brand-soft text-brand-dark" : "text-ink/80 hover:bg-brand-faint"
      }`}
    >
      {label}
    </Link>
  );
}
