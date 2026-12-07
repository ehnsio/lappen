import { describe, expect, it } from "vitest";
import { addDays, dayName, importPart, mondayOf, nextWeek, splitWeeks, stockholmDate, weekOf } from "./weeks";

describe("offer weeks", () => {
  it("counts weeks from Monday to Sunday", () => {
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(mondayOf("2026-12-10")).toBe("2026-12-07");
    expect(nextWeek("2026-12-13")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(nextWeek("2026-12-30")).toEqual({ from: "2027-01-04", to: "2027-01-10" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("uses Swedish time, not UTC", () => {
    // Sunday 23:30 UTC is already Monday in Sweden.
    expect(stockholmDate(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-14");
  });

  it("puts running offers in now, next week's in next, and the rest nowhere", () => {
    const today = "2026-12-10"; // a Thursday
    expect(weekOf({ validFrom: "2026-11-30", validTo: "2026-12-25" }, today)).toBe("now");
    expect(weekOf({ validTo: "2026-12-13" }, today)).toBe("now");
    expect(weekOf({ validFrom: "2026-12-14", validTo: "2026-12-20" }, today)).toBe("next");
    expect(weekOf({ validFrom: "2026-12-17", validTo: "2026-12-20" }, today)).toBe("next");
    // Later this week, the week after next, or over.
    expect(weekOf({ validFrom: "2026-12-11", validTo: "2026-12-13" }, today)).toBeNull();
    expect(weekOf({ validFrom: "2026-12-21", validTo: "2026-12-27" }, today)).toBeNull();
    expect(weekOf({ validFrom: "2026-12-01", validTo: "2026-12-09" }, today)).toBeNull();
    const split = splitWeeks([{ validFrom: "2026-12-07", validTo: "2026-12-13" }, { validFrom: "2026-12-14", validTo: "2026-12-20" }], today);
    expect([split.now.length, split.next.length]).toEqual([1, 1]);
  });

  it("parts an import into the offers running now and the weeks the others start in", () => {
    expect(importPart("2026-12-01", "2026-12-13")).toBe("now");
    expect(importPart("2026-12-13", "2026-12-13")).toBe("now");
    expect(importPart("2026-12-17", "2026-12-13")).toBe("2026-12-14");
  });

  it("names a day the way the app writes it", () => {
    expect(dayName("2026-12-14")).toBe("mån 14/12");
    expect(dayName("2026-12-17")).toBe("tors 17/12");
  });
});
