// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Component } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  class SessionError extends Error {}
  return { ApiError, SessionError, getOrganizations: vi.fn(), createOrganization: vi.fn() };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import { ApiError, SessionError, createOrganization, getOrganizations } from "@/lib/api";
import { OrganizationsView } from "./organizations-view";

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
  vi.mocked(getOrganizations).mockResolvedValue({
    organizations: [
      { id: "o1", name: "Eskaton", siteCount: 3 },
      { id: "o2", name: "Empty Org", siteCount: 1 },
    ],
  });
});

const openForm = async () => userEvent.click(await screen.findByRole("button", { name: "+ New organization" }));

describe("OrganizationsView: cards", () => {
  it("shows one card per organization with its site count, and a count", async () => {
    render(<OrganizationsView />);
    expect(await screen.findByRole("heading", { level: 2, name: "Eskaton" })).toBeTruthy();
    expect(screen.getByText("2 active organizations")).toBeTruthy();
    expect(within(screen.getAllByRole("article")[0]).getByText("3 sites")).toBeTruthy();
    expect(within(screen.getAllByRole("article")[1]).getByText("1 site")).toBeTruthy();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/organization/?id=o1", "/organization/?id=o2"]);
  });

  it("says so when there are none yet", async () => {
    vi.mocked(getOrganizations).mockResolvedValue({ organizations: [] });
    render(<OrganizationsView />);
    expect(await screen.findByText(/No organizations yet/)).toBeTruthy();
  });

  it("hands a load failure to the error page", async () => {
    vi.mocked(getOrganizations).mockRejectedValue(new Error("boom"));
    render(<Boundary><OrganizationsView /></Boundary>);
    expect(await screen.findByText("caught: boom")).toBeTruthy();
  });
});

describe("OrganizationsView: new organization", () => {
  it("opens the form and closes it on Cancel without calling the API", async () => {
    render(<OrganizationsView />);
    await openForm();
    expect(screen.getByRole("form", { name: "New organization" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "New organization" })).toBeNull();
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("creates it with the trimmed name, closes the form and reloads the cards", async () => {
    vi.mocked(createOrganization).mockResolvedValue({ id: "o3", name: "Oak", siteCount: 0 });
    render(<OrganizationsView />);
    await openForm();
    await userEvent.type(screen.getByLabelText("Name"), "  Oak ");
    vi.mocked(getOrganizations).mockResolvedValue({ organizations: [{ id: "o3", name: "Oak", siteCount: 0 }] });
    await userEvent.click(screen.getByRole("button", { name: "Create organization" }));
    await waitFor(() => expect(createOrganization).toHaveBeenCalledWith("Oak"));
    expect(await screen.findByRole("heading", { level: 2, name: "Oak" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "New organization" })).toBeNull();
    expect(getOrganizations).toHaveBeenCalledTimes(2);
  });

  it("shows the API's message and keeps what was typed (taken name)", async () => {
    vi.mocked(createOrganization).mockRejectedValue(new ApiError(409, "An organization with this name already exists"));
    render(<OrganizationsView />);
    await openForm();
    await userEvent.type(screen.getByLabelText("Name"), "Eskaton");
    await userEvent.click(screen.getByRole("button", { name: "Create organization" }));
    expect((await screen.findByRole("alert")).textContent).toBe("An organization with this name already exists");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Eskaton");
  });

  it("says the server cannot be reached for a network failure", async () => {
    vi.mocked(createOrganization).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<OrganizationsView />);
    await openForm();
    await userEvent.type(screen.getByLabelText("Name"), "Oak");
    await userEvent.click(screen.getByRole("button", { name: "Create organization" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Cannot reach the server. Please try again shortly.");
  });

  it("sends an ended session to the login page", async () => {
    vi.mocked(createOrganization).mockRejectedValue(new SessionError());
    render(<OrganizationsView />);
    await openForm();
    await userEvent.type(screen.getByLabelText("Name"), "Oak");
    await userEvent.click(screen.getByRole("button", { name: "Create organization" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?reason=expired"));
  });
});
