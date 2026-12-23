// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resident } from "@/lib/residents";

vi.mock("@/lib/api", () => ({ getMe: vi.fn(), getResidents: vi.fn() }));
vi.mock("@/lib/zone-pref", () => ({ useZoneChoice: () => "site" }));
let query = new URLSearchParams();
const router = { replace: vi.fn() }; // one object, like the real router: a new one each render would make useApi reload every time
vi.mock("next/navigation", () => ({ useSearchParams: () => query, useRouter: () => router }));

import { getMe, getResidents } from "@/lib/api";
import { ResidentsView } from "./residents-view";

const res = (id: string, over: Partial<Resident> = {}): Resident => ({
  weartechUserId: id, firstName: "Anna", lastName: "Silva", deviceId: "dev1", lastLocation: null, lastPacketAt: null, baseLocation: null, distanceFromBaseMeters: null, alert: null, ...over,
});
const reply = (residents: Resident[]) => vi.mocked(getResidents).mockResolvedValue({ count: residents.length, residents });

beforeEach(() => {
  vi.clearAllMocks();
  query = new URLSearchParams();
  vi.mocked(getMe).mockResolvedValue({ weartechUserId: "a@b.c", role: "site_admin", site: { id: "1", name: "Site", timeZone: "America/Los_Angeles" } });
});

describe("ResidentsView", () => {
  it("Sync loads the residents again", async () => {
    reply([res("a@x.org")]);
    render(<ResidentsView />);
    await screen.findByText("a@x.org");
    expect(getResidents).toHaveBeenCalledTimes(1);

    reply([res("a@x.org"), res("b@x.org")]);
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    await screen.findByText("b@x.org");
    expect(getResidents).toHaveBeenCalledTimes(2);
  });

  it("Sync brings in a newer Last Packet time", async () => {
    reply([res("a@x.org", { lastPacketAt: "2026-12-04T20:05:00.000Z" })]);
    render(<ResidentsView />);
    await screen.findByText(/12:05:00 PM/);

    reply([res("a@x.org", { lastPacketAt: "2026-12-04T20:30:00.000Z" })]);
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    await screen.findByText(/12:30:00 PM/);
    expect(screen.queryByText(/12:05:00 PM/)).toBeNull();
  });

  it("shows a row per resident with location, distance and latest alert", async () => {
    reply([res("a@x.org", { lastLocation: { lat: 10, lon: 20, at: new Date().toISOString() }, lastPacketAt: "2026-12-04T20:05:00.000Z", baseLocation: { lat: 10, lon: 20 }, distanceFromBaseMeters: 35, alert: "NEST" })]);
    render(<ResidentsView />);
    const row = (await screen.findAllByRole("row"))[1];
    const cells = within(row).getAllByRole("cell").map((c) => c.textContent);
    expect(cells[0]).toBe("1");
    expect(cells[1]).toBe("a@x.org");
    expect(cells[5]).toContain("10.00000, 20.00000");
    expect(cells[5]).toContain("just now");
    expect(cells[6]).toContain("Dec 4, 12:05:00 PM"); // 20:05 UTC in the site's zone
    expect(cells[8]).toBe("35 m");
    expect(cells[9]).toBe("Nest");
    expect(within(row).getByRole("link").getAttribute("href")).toBe("https://www.google.com/maps?q=10,20");
  });

  it("shows dashes for missing data", async () => {
    reply([res("a@x.org", { firstName: null })]);
    render(<ResidentsView />);
    const cells = within((await screen.findAllByRole("row"))[1]).getAllByRole("cell").map((c) => c.textContent);
    expect(cells.slice(5)).toEqual(["—", "—", "—", "—", "—"]);
    expect(cells[2]).toBe("—");
  });

  it("searches by name and filters by alert from the URL", async () => {
    reply([res("a@x.org", { alert: "FALL" }), res("b@x.org", { firstName: "Bob", lastName: "Stone" })]);
    query = new URLSearchParams({ q: "bob" });
    const { unmount } = render(<ResidentsView />);
    expect(await screen.findAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("b@x.org")).toBeTruthy();
    unmount();

    query = new URLSearchParams({ alert: "FALL" });
    render(<ResidentsView />);
    await screen.findByText("a@x.org");
    expect(screen.queryByText("b@x.org")).toBeNull();
  });

  it("says so when nothing matches", async () => {
    reply([res("a@x.org")]);
    query = new URLSearchParams({ q: "zzz" });
    render(<ResidentsView />);
    expect(await screen.findByText("No residents match.")).toBeTruthy();
  });
});
