// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  class SessionError extends Error {}
  return { ApiError, SessionError, getPeople: vi.fn(), addCaregiver: vi.fn(), addResident: vi.fn(), addDevice: vi.fn() };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import { ApiError, addCaregiver, addDevice, getPeople } from "@/lib/api";
import { PeopleView } from "./people-view";

const people = {
  caregivers: [{ id: "c1", email: "cy@x.org", name: "Cy Gee" }],
  residents: [{ id: "r1", email: "rae@x.org", name: "Rae Ann", room: "12", fallProfile: "high", devices: [{ deviceId: "12345678", name: "Watch", active: true }] }],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPeople).mockResolvedValue(people);
});

describe("PeopleView", () => {
  it("lists residents first, then caregivers and devices from the tabs, with counts", async () => {
    render(<PeopleView />);
    expect(await screen.findByText("Rae Ann")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: /Caregivers/ }));
    expect(screen.getByText("Cy Gee")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: /Devices/ }));
    expect(screen.getByText("12345678")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Devices/ }).textContent).toContain("1");
  });

  it("says so when a tab is empty", async () => {
    vi.mocked(getPeople).mockResolvedValue({ caregivers: [], residents: [] });
    render(<PeopleView />);
    expect(await screen.findByText("No residents yet.")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: /Devices/ }));
    expect(screen.getByText("No devices yet.")).toBeTruthy();
  });

  it("adds a device to the chosen resident, then reloads the lists", async () => {
    vi.mocked(addDevice).mockResolvedValue(undefined);
    render(<PeopleView />);
    await screen.findByText("Rae Ann");
    await userEvent.click(screen.getByRole("tab", { name: /Devices/ }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add device" }));
    await userEvent.selectOptions(screen.getByLabelText("Resident"), "r1");
    await userEvent.type(screen.getByLabelText("Device ID"), "87654321");
    await userEvent.type(screen.getByLabelText("Device name"), "Wrist");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(addDevice).toHaveBeenCalledWith("r1", { deviceId: "87654321", deviceName: "Wrist" }));
    await waitFor(() => expect(getPeople).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("form", { name: "New device" })).toBeNull();
  });

  it("shows the API's message in the form when adding fails, and keeps the form open", async () => {
    vi.mocked(addCaregiver).mockRejectedValue(new ApiError(400, "User already exists"));
    render(<PeopleView />);
    await screen.findByText("Rae Ann");
    await userEvent.click(screen.getByRole("tab", { name: /Caregivers/ }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add caregiver" }));
    await userEvent.type(screen.getByLabelText("First name"), "Ann");
    await userEvent.type(screen.getByLabelText("Last name"), "Lee");
    await userEvent.type(screen.getByLabelText("Email (their user ID)"), "ann@x.org");
    await userEvent.type(screen.getByLabelText("Password"), "Pw-1234x");
    await userEvent.type(screen.getByLabelText("Phone"), "555");
    await userEvent.type(screen.getByLabelText("Emergency contact"), "556");
    await userEvent.type(screen.getByLabelText("Date of birth"), "1950-01-02");
    await userEvent.upload(screen.getByLabelText("Photo"), new File(["x"], "me.png", { type: "image/png" }));
    fireEvent.submit(screen.getByRole("form", { name: "New caregiver" })); // jsdom does not count an uploaded file as satisfying "required"
    expect((await screen.findByRole("alert")).textContent).toBe("User already exists");
    expect(addCaregiver).toHaveBeenCalledWith(expect.objectContaining({ email: "ann@x.org", dob: "01-02-1950" }));
    expect(screen.getByRole("form", { name: "New caregiver" })).toBeTruthy();
  });
});
