// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
let pathname = "/alerts/";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => pathname }));
vi.mock("@/lib/session", () => ({ getToken: vi.fn(), getRole: vi.fn(), getSite: vi.fn(() => null) }));

import { getRole, getSite, getToken } from "@/lib/session";
import { AuthGate } from "./auth-gate";

beforeEach(() => {
  vi.clearAllMocks();
  pathname = "/alerts/";
  vi.mocked(getRole).mockReturnValue("site_admin");
});

describe("AuthGate", () => {
  it("shows the page when there is a session", () => {
    vi.mocked(getToken).mockReturnValue("tok");
    render(<AuthGate><p>protected page</p></AuthGate>);
    expect(screen.getByText("protected page")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to the login page and never shows the page", () => {
    vi.mocked(getToken).mockReturnValue(null);
    render(<AuthGate><p>protected page</p></AuthGate>);
    expect(screen.queryByText("protected page")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows only an empty placeholder while it checks (so the prerendered HTML holds nothing protected)", () => {
    vi.mocked(getToken).mockReturnValue(null);
    const { container } = render(<AuthGate><p>protected page</p></AuthGate>);
    expect(container.textContent).toBe("");
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
  });

  describe("roles", () => {
    beforeEach(() => vi.mocked(getToken).mockReturnValue("tok"));

    it.each(["/alerts/", "/alert/", "/"])("sends a super admin with no site chosen from %s to /sites and never shows the page", (path) => {
      vi.mocked(getRole).mockReturnValue("super_admin");
      pathname = path;
      render(<AuthGate><p>protected page</p></AuthGate>);
      expect(screen.queryByText("protected page")).toBeNull();
      expect(replace).toHaveBeenCalledWith("/sites");
    });

    it("lets a super admin into the site pages once a site is chosen", () => {
      vi.mocked(getRole).mockReturnValue("super_admin");
      vi.mocked(getSite).mockReturnValue({ id: "s1", name: "Gordon Manor" });
      pathname = "/alerts/";
      render(<AuthGate><p>protected page</p></AuthGate>);
      expect(screen.getByText("protected page")).toBeTruthy();
      expect(replace).not.toHaveBeenCalled();
    });

    it.each(["/sites/", "/sites", "/organizations/", "/organizations", "/organization/"])("lets a super admin into %s", (path) => {
      vi.mocked(getRole).mockReturnValue("super_admin");
      pathname = path;
      render(<AuthGate><p>protected page</p></AuthGate>);
      expect(screen.getByText("protected page")).toBeTruthy();
      expect(replace).not.toHaveBeenCalled();
    });

    it("sends a site admin from /sites to /alerts and never shows the page", () => {
      pathname = "/sites/";
      render(<AuthGate><p>protected page</p></AuthGate>);
      expect(screen.queryByText("protected page")).toBeNull();
      expect(replace).toHaveBeenCalledWith("/alerts");
    });

    it("does not treat a look-alike path as the sites page", () => {
      pathname = "/sitesx/";
      render(<AuthGate><p>protected page</p></AuthGate>);
      expect(screen.getByText("protected page")).toBeTruthy();
    });
  });
});
