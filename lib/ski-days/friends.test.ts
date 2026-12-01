import { describe, expect, it } from "vitest";
import { friendTotals, parseDisplayName } from "./friends";

const day = (user_id: string, d: string, mountain_id = 1) => ({
  user_id,
  mountain_id,
  day: d,
});

describe("friendTotals", () => {
  it("counts distinct days and mountains per member, most days first", () => {
    const rows = friendTotals(
      [
        day("me", "2026-12-20"),
        day("me", "2026-12-20", 2),
        day("pat", "2026-12-20"),
        day("pat", "2026-12-21"),
        day("pat", "2026-12-22", 3),
        day("x", "2026-12-20"),
        day("y", "2026-12-21"),
      ],
      [{ user_id: "pat", display_name: " Pat " }],
      "me",
    );
    expect(rows.map((r) => [r.name, r.days, r.mountains, r.isMe])).toEqual([
      ["Pat", 3, 2, false],
      ["You", 1, 2, true],
      ["Friend 1", 1, 1, false],
      ["Friend 2", 1, 1, false],
    ]);
  });

  it("calls a lone unnamed member Friend", () => {
    const rows = friendTotals([day("x", "2026-12-20")], [], "me");
    expect(rows[0].name).toBe("Friend");
  });
});

describe("parseDisplayName", () => {
  it("trims, collapses spaces and limits length", () => {
    expect(parseDisplayName("  Chris   H ")).toEqual({
      ok: true,
      name: "Chris H",
    });
    expect(parseDisplayName("   ")).toEqual({ ok: true, name: null });
    expect(parseDisplayName("x".repeat(41)).ok).toBe(false);
  });
});
