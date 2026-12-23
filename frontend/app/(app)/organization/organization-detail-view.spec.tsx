// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Component } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let search = "id=o1";
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  class SessionError extends Error {}
  return { ApiError, SessionError, ME_CHANGED: "me-changed", getOrganizationSites: vi.fn() };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));

import { ApiError, getOrganizationSites } from "@/lib/api";
import { getSite } from "@/lib/session";
import { OrganizationDetailView } from "./organization-detail-view";

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p>caught: {this.state.error.message}</p> : this.props.children;
  }
}

const site = (n: number) => ({ id: `s${n}`, name: `Site ${n}`, email: `s${n}@x.org`, address: `${n} Main Rd`, type: "ASSISTED", contact: "555", timeZone: null });

beforeEach(() => {
  vi.clearAllMocks();
  search = "id=o1";
  vi.mocked(getOrganizationSites).mockResolvedValue({ organization: { id: "o1", name: "Eskaton" }, sites: [site(1), site(2)] });
});

describe("OrganizationDetailView", () => {
  it("asks for the organization in the URL and shows its name, count, back link and only its site cards", async () => {
    render(<OrganizationDetailView />);
    expect(await screen.findByRole("heading", { level: 1, name: "Eskaton" })).toBeTruthy();
    expect(getOrganizationSites).toHaveBeenCalledWith("o1");
    expect(screen.getByText("2 sites")).toBeTruthy();
    expect(screen.getByRole("link", { name: "← Organizations" }).getAttribute("href")).toBe("/organizations/");
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("Site 1")).toBeTruthy();
  });

  it("opens a site's alerts from its card, with that site chosen", async () => {
    render(<OrganizationDetailView />);
    const link = await screen.findByRole("link", { name: /Site 2/ });
    expect(link.getAttribute("href")).toBe("/alerts/");
    link.addEventListener("click", (e) => e.preventDefault()); // jsdom cannot navigate
    fireEvent.click(link);
    expect(getSite()).toEqual({ id: "s2", name: "Site 2" });
  });

  it("says so for an organization without sites", async () => {
    vi.mocked(getOrganizationSites).mockResolvedValue({ organization: { id: "o1", name: "Empty" }, sites: [] });
    render(<OrganizationDetailView />);
    expect(await screen.findByText("No sites in this organization yet.")).toBeTruthy();
  });

  it("shows not found for an unknown organization and for no id", async () => {
    vi.mocked(getOrganizationSites).mockRejectedValue(new ApiError(404, "Organization not found"));
    const { unmount } = render(<OrganizationDetailView />);
    expect(await screen.findByText("Not found")).toBeTruthy();
    unmount();
    search = "";
    render(<OrganizationDetailView />);
    expect(await screen.findByText("Not found")).toBeTruthy();
  });

  it("hands any other failure to the error page", async () => {
    vi.mocked(getOrganizationSites).mockRejectedValue(new Error("boom"));
    render(<Boundary><OrganizationDetailView /></Boundary>);
    expect(await screen.findByText("caught: boom")).toBeTruthy();
  });
});
