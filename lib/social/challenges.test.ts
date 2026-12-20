import { describe, expect, it } from "vitest";
import {
  defaultDates,
  parseChallengeForm,
  phaseLabel,
  phaseOf,
  rankStandings,
  scoreLabel,
} from "./challenges";

const TODAY = "2026-12-20";
const FRIEND = "00000000-0000-0000-0000-00000000000a";

function form(fields: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields))
    for (const x of [v].flat()) f.append(k, x);
  return f;
}

const base = {
  title: "  Most   days ",
  metric: "days",
  starts_on: "2026-12-20",
  ends_on: "2027-04-30",
};

describe("parseChallengeForm", () => {
  it("parses a valid form and dedupes invites", () => {
    const r = parseChallengeForm(
      form({ ...base, invite: [FRIEND, FRIEND.toUpperCase(), "junk"] }),
      TODAY,
    );
    expect(r).toEqual({
      ok: true,
      value: {
        title: "Most days",
        metric: "days",
        mountainId: null,
        startsOn: "2026-12-20",
        endsOn: "2027-04-30",
        invite: [FRIEND],
      },
    });
  });

  it("needs a mountain only for days at one mountain", () => {
    expect(
      parseChallengeForm(form({ ...base, metric: "days_at" }), TODAY).ok,
    ).toBe(false);
    const r = parseChallengeForm(
      form({ ...base, metric: "days_at", mountain_id: "7" }),
      TODAY,
    );
    expect(r.ok && r.value.mountainId).toBe(7);
    const d = parseChallengeForm(
      form({ ...base, metric: "days", mountain_id: "7" }),
      TODAY,
    );
    expect(d.ok && d.value.mountainId).toBeNull();
  });

  it.each([
    [{ title: " " }, "Give the challenge a name."],
    [{ title: "x".repeat(81) }, "Keep the name under 80 characters."],
    [{ metric: "vertical" }, "Pick what to count."],
    [{ starts_on: "2026-02-30" }, "Pick a start and end date."],
    [{ ends_on: "2026-12-01" }, "The end date is before the start."],
    [{ ends_on: "2028-01-01" }, "Keep it to a year or less."],
    [
      { starts_on: "2026-11-01", ends_on: "2026-12-01" },
      "That challenge would already be over.",
    ],
  ])("refuses %o", (change, message) => {
    expect(parseChallengeForm(form({ ...base, ...change }), TODAY)).toEqual({
      ok: false,
      message,
    });
  });
});

describe("phases", () => {
  const c = { starts_on: "2026-12-22", ends_on: "2026-12-31" };
  it("labels where a challenge stands", () => {
    expect(phaseOf(c, TODAY)).toBe("upcoming");
    expect(phaseLabel(c, TODAY)).toBe("Starts in 2 days");
    expect(phaseLabel(c, "2026-12-21")).toBe("Starts tomorrow");
    expect(phaseLabel(c, "2026-12-30")).toBe("1 day left");
    expect(phaseLabel(c, "2026-12-31")).toBe("Last day");
    expect(phaseLabel(c, "2026-12-25")).toBe("6 days left");
    expect(phaseLabel(c, "2027-01-01")).toBe("Finished");
  });
});

describe("rankStandings", () => {
  it("ranks by score, shares ties, names you", () => {
    const s = rankStandings(
      [
        { user_id: "b", score: 3, last_day: "2026-12-19" },
        { user_id: "me", score: 5, last_day: "2026-12-18" },
        { user_id: "c", score: 3, last_day: "2026-12-10" },
        { user_id: "d", score: 0, last_day: null },
      ],
      [
        { user_id: "b", display_name: "Ben" },
        { user_id: "c", display_name: "Cat" },
      ],
      "me",
    );
    expect(s.map((x) => [x.rank, x.name, x.score])).toEqual([
      [1, "You", 5],
      [2, "Cat", 3],
      [2, "Ben", 3],
      [4, "Unnamed member", 0],
    ]);
  });
});

describe("helpers", () => {
  it("pluralises scores", () => {
    expect(scoreLabel("days", 1)).toBe("1 day");
    expect(scoreLabel("mountains", 2)).toBe("2 mountains");
  });

  it("defaults to the rest of the season", () => {
    expect(defaultDates("2026-12-20")).toEqual({
      startsOn: "2026-12-20",
      endsOn: "2027-04-30",
    });
    expect(defaultDates("2027-02-01").endsOn).toBe("2027-04-30");
    expect(defaultDates("2027-05-10").endsOn).toBe("2028-04-30");
  });
});
