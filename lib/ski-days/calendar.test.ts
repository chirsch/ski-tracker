import { describe, expect, it } from "vitest";
import { seasonCalendar } from "./calendar";

describe("seasonCalendar", () => {
  const days = [
    { mountain_id: 1, day: "2026-12-20", rating: 3 },
    { mountain_id: 2, day: "2026-12-20", rating: 5 },
    { mountain_id: 1, day: "2027-01-03", rating: null },
  ];

  it("spans Nov 1 to Apr 30 in Sunday-first weeks", () => {
    const cal = seasonCalendar(2026, days, "2027-01-05");
    expect(cal.first).toBe("2026-11-01");
    expect(cal.last).toBe("2027-04-30");
    // Nov 1 2026 is a Sunday; Apr 30 2027 is a Friday.
    expect(cal.weeks[0][0]).toMatchObject({
      day: "2026-11-01",
      outside: false,
    });
    const lastWeek = cal.weeks.at(-1)!;
    expect(lastWeek[5].day).toBe("2027-04-30");
    expect(lastWeek[6].outside).toBe(true);
    expect(cal.weeks.every((w) => w.length === 7)).toBe(true);
    expect(cal.months.map((m) => m.label)).toEqual([
      "Nov",
      "Dec",
      "Jan",
      "Feb",
      "Mar",
      "Apr",
    ]);
  });

  it("merges two mountains on one day and keeps the best rating", () => {
    const cal = seasonCalendar(2026, days, "2027-01-05");
    const cell = cal.weeks.flat().find((c) => c.day === "2026-12-20")!;
    expect(cell.mountainIds).toEqual([1, 2]);
    expect(cell.rating).toBe(5);
    expect(cal.weeks.flat().find((c) => c.day === "2027-01-06")!.future).toBe(
      true,
    );
  });

  it("stretches to cover days logged outside the usual months", () => {
    const cal = seasonCalendar(
      2026,
      [{ mountain_id: 1, day: "2027-05-15", rating: null }],
      "2027-06-01",
    );
    expect(cal.last).toBe("2027-05-15");
    expect(cal.months.at(-1)!.label).toBe("May");
  });
});
