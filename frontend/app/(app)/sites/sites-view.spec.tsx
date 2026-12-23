// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Component } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteCard } from "@/lib/api";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  class SessionError extends Error {}
  return { ApiError, SessionError, getSites: vi.fn(), createSite: vi.fn(), getOrganizations: vi.fn(), addSiteToOrganization: vi.fn() };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import { ApiError, SessionError, addSiteToOrganization, createSite, getOrganizations, getSites } from "@/lib/api";
import { SitesView } from "./sites-view";

const card = (n: number, over: Partial<SiteCard> = {}): SiteCard => ({
  id: `s${n}`,
  name: `Site ${n}`,
  email: `site${n}@x.org`,
  address: `${n} Main Rd`,
  type: "ASSISTED",
  contact: `555-000${n}`,
  ...over,
});

// What the app's error page does: catches what the view throws.
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p>caught: {this.state.error.message}</p> : this.props.children;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSites).mockResolvedValue({ sites: [card(1), card(2, { type: "MEMORY_CARE" })] });
  vi.mocked(getOrganizations).mockResolvedValue({ organizations: [{ id: "o1", name: "Acme Care", siteCount: 0 }] });
  vi.mocked(addSiteToOrganization).mockResolvedValue(undefined);
});

const fillForm = async () => {
  await userEvent.type(screen.getByLabelText("Name"), "Oak Manor");
  await userEvent.type(screen.getByLabelText("Email"), "oak@manor.org");
  await userEvent.type(screen.getByLabelText("Address"), "4 Main Rd");
  await userEvent.type(screen.getByLabelText("Phone"), "555-0199");
  await userEvent.selectOptions(screen.getByLabelText("Type"), "ASSISTED");
  await screen.findByRole("option", { name: "Acme Care" });
  await userEvent.selectOptions(screen.getByLabelText("Organization"), "o1");
};

describe("SitesView: cards", () => {
  it("shows one card per site with its type, address, phone and email, and a count", async () => {
    render(<SitesView />);
    expect(await screen.findByRole("heading", { level: 2, name: "Site 1" })).toBeTruthy();
    expect(screen.getByText("2 active sites")).toBeTruthy();
    const first = within(screen.getAllByRole("article")[0]);
    expect(first.getByText("Assisted")).toBeTruthy();
    expect(first.getByText("1 Main Rd")).toBeTruthy();
    expect(first.getByText("555-0001")).toBeTruthy();
    expect(first.getByText("site1@x.org")).toBeTruthy();
    const second = within(screen.getAllByRole("article")[1]);
    expect(second.getByText("Memory care")).toBeTruthy();
  });

  it("shows placeholders for missing fields and a singular count for one site", async () => {
    vi.mocked(getSites).mockResolvedValue({ sites: [{ id: "x", name: null, email: null, address: null, type: null, contact: null }] });
    render(<SitesView />);
    expect(await screen.findByText("Unnamed site")).toBeTruthy();
    expect(screen.getByText("1 active site")).toBeTruthy();
    expect(screen.getByText("No address")).toBeTruthy();
    expect(screen.getByText("No phone")).toBeTruthy();
    expect(screen.getByText("No email")).toBeTruthy();
  });

  it("says so when there are no sites yet", async () => {
    vi.mocked(getSites).mockResolvedValue({ sites: [] });
    render(<SitesView />);
    expect(await screen.findByText(/No sites yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ New site" })).toBeTruthy();
  });

  it("hands a load failure to the error page", async () => {
    vi.mocked(getSites).mockRejectedValue(new Error("boom"));
    render(<Boundary><SitesView /></Boundary>);
    expect(await screen.findByText("caught: boom")).toBeTruthy();
  });
});

describe("SitesView: new site", () => {
  it("opens the form from the button and closes it on Cancel without calling the API", async () => {
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    expect(screen.getByRole("form", { name: "New site" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ New site" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "New site" })).toBeNull();
    expect(createSite).not.toHaveBeenCalled();
  });

  it("creates the site with the trimmed fields, closes the form and reloads the cards", async () => {
    vi.mocked(createSite).mockResolvedValue(card(3));
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    vi.mocked(getSites).mockResolvedValue({ sites: [card(1), card(2), card(3, { name: "Oak Manor" })] });
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));

    await waitFor(() => expect(createSite).toHaveBeenCalledWith({ name: "Oak Manor", email: "oak@manor.org", address: "4 Main Rd", contact: "555-0199", type: "ASSISTED" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Oak Manor" })).toBeTruthy();
    expect(addSiteToOrganization).toHaveBeenCalledWith("o1", "s3");
    expect(screen.queryByRole("form", { name: "New site" })).toBeNull();
    expect(getSites).toHaveBeenCalledTimes(2);
  });

  it("shows the API's message inside the form and keeps what was typed (taken email)", async () => {
    vi.mocked(createSite).mockRejectedValue(new ApiError(409, "A site with this email already exists"));
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    expect((await screen.findByRole("alert")).textContent).toBe("A site with this email already exists");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Oak Manor");
    expect((screen.getByRole("button", { name: "Create site" }) as HTMLButtonElement).disabled).toBe(false); // can be retried
    expect(getSites).toHaveBeenCalledTimes(1); // nothing was created: no reload
  });

  it("retries only the link when the site was created but linking it failed", async () => {
    vi.mocked(createSite).mockResolvedValue(card(3));
    vi.mocked(addSiteToOrganization).mockRejectedValueOnce(new ApiError(404, "Organization not found"));
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The site was created, but not added to the organization: Organization not found");
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New site" })).toBeNull());
    expect(createSite).toHaveBeenCalledTimes(1);
    expect(addSiteToOrganization).toHaveBeenCalledTimes(2);
  });

  it("says the server cannot be reached for a network failure", async () => {
    vi.mocked(createSite).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Cannot reach the server. Please try again shortly.");
  });

  it("disables the buttons and says 'Creating…' while the request runs", async () => {
    let finish!: (v: SiteCard) => void;
    vi.mocked(createSite).mockReturnValue(new Promise((r) => (finish = r)));
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    expect((await screen.findByRole("button", { name: "Creating…" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    finish(card(3));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New site" })).toBeNull());
  });

  it("sends an ended session to the login page", async () => {
    vi.mocked(createSite).mockRejectedValue(new SessionError());
    render(<SitesView />);
    await userEvent.click(await screen.findByRole("button", { name: "+ New site" }));
    await fillForm();
    await userEvent.click(screen.getByRole("button", { name: "Create site" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?reason=expired"));
  });
});
