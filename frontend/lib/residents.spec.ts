import { describe, expect, it } from "vitest";
import { filterResidents, residentsHref, timeAgo, validAlertFilter } from "./residents";
import type { Resident } from "./residents";

const r = (id: string, first: string | null, last: string | null, alert: Resident["alert"] = null): Resident => ({
  weartechUserId: id, firstName: first, lastName: last, deviceId: null, lastLocation: null, lastPacketAt: null, baseLocation: null, distanceFromBaseMeters: null, alert,
});
const list = [r("anna@x.org", "Anna", "Silva", "NEST"), r("bob@x.org", "Bob", "Stone"), r("cy@x.org", null, null, "FALL")];
const ids = (rs: Resident[]) => rs.map((x) => x.weartechUserId);

describe("filterResidents", () => {
  it("searches first name, last name, both, or user ID, in any case", () => {
    expect(ids(filterResidents(list, "ANNA", undefined))).toEqual(["anna@x.org"]);
    expect(ids(filterResidents(list, "stone", undefined))).toEqual(["bob@x.org"]);
    expect(ids(filterResidents(list, "  bob   stone ", undefined))).toEqual(["bob@x.org"]);
    expect(ids(filterResidents(list, "cy@", undefined))).toEqual(["cy@x.org"]);
    expect(filterResidents(list, "nobody", undefined)).toEqual([]);
  });

  it("filters by alert type (any selected), and NONE for residents without an alert", () => {
    expect(ids(filterResidents(list, "", "NEST"))).toEqual(["anna@x.org"]);
    expect(ids(filterResidents(list, "", "FALL,NEST"))).toEqual(["anna@x.org", "cy@x.org"]);
    expect(ids(filterResidents(list, "", "NONE"))).toEqual(["bob@x.org"]);
    expect(ids(filterResidents(list, "", "NONE,FALL"))).toEqual(["bob@x.org", "cy@x.org"]);
    expect(filterResidents(list, "", "DOOR")).toEqual([]);
  });

  it("combines search and filter", () => {
    expect(filterResidents(list, "bob", "NEST")).toEqual([]);
  });
});

describe("helpers", () => {
  it("validAlertFilter keeps only known keys, in chip order", () => {
    expect(validAlertFilter("FALL,junk,DOOR")).toBe("DOOR,FALL");
    expect(validAlertFilter("junk")).toBeUndefined();
    expect(validAlertFilter(undefined)).toBeUndefined();
  });

  it("timeAgo", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(timeAgo("2026-12-04T11:56:00Z", now)).toBe("4 min ago");
    expect(timeAgo("2026-12-04T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-12-04T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-12-02T12:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo(null, now)).toBe("—");
    expect(timeAgo("bad", now)).toBe("—");
  });

  it("residentsHref leaves blanks out", () => {
    expect(residentsHref({})).toBe("/residents/");
    expect(residentsHref({ q: "a b", alert: "NEST" })).toBe("/residents/?q=a+b&alert=NEST");
  });
});
