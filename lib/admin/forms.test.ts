import { describe, expect, it } from "vitest";
import { parseInviteForm, parseMountainForm, slugify } from "./forms";

const ADAPTERS = ["orda"];

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const jay = {
  name: "Jay Peak",
  state: "vt",
  lat: "44.9379",
  lon: "-72.5045",
  base_elev_ft: "1,815",
  summit_elev_ft: "3968",
  conditions_url: "https://jaypeakresort.com/conditions",
  adapter: "orda",
};

describe("slugify", () => {
  it.each([
    ["Jay Peak", "jay-peak"],
    ["  Mount Snow!! ", "mount-snow"],
    ["Mont-Sainte-Anne", "mont-sainte-anne"],
    ["Mont Tremblant (Québec)", "mont-tremblant-quebec"],
  ])("%j -> %j", (input, out) => expect(slugify(input)).toBe(out));
});

describe("parseMountainForm", () => {
  it("fills in defaults and normalizes values", () => {
    const r = parseMountainForm(form(jay), ADAPTERS);
    expect(r).toEqual({
      ok: true,
      value: {
        slug: "jay-peak",
        name: "Jay Peak",
        region: "Northeast",
        state: "VT",
        lat: 44.9379,
        lon: -72.5045,
        base_elev_ft: 1815,
        summit_elev_ft: 3968,
        timezone: "America/New_York",
        conditions_url: "https://jaypeakresort.com/conditions",
        tickets_url: null,
        adapter: "orda",
      },
    });
  });

  it("keeps an explicit slug, region, time zone and tickets URL", () => {
    const r = parseMountainForm(
      form({
        ...jay,
        slug: "Jay",
        region: "Vermont",
        timezone: "America/Toronto",
        tickets_url: "https://jaypeakresort.com/tickets",
      }),
      ADAPTERS,
    );
    expect(r.ok && r.value).toMatchObject({
      slug: "jay",
      region: "Vermont",
      timezone: "America/Toronto",
      tickets_url: "https://jaypeakresort.com/tickets",
    });
  });

  it("reports each bad field", () => {
    const r = parseMountainForm(
      form({
        name: "",
        slug: "Bad Slug",
        state: "Vermont",
        lat: "95",
        lon: "abc",
        base_elev_ft: "2000.5",
        summit_elev_ft: "3000",
        timezone: "Mars/Olympus",
        conditions_url: "javascript:alert(1)",
        tickets_url: "not a url",
        adapter: "vail",
      }),
      ADAPTERS,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(
      [
        "adapter",
        "base_elev_ft",
        "conditions_url",
        "lat",
        "lon",
        "name",
        "slug",
        "state",
        "tickets_url",
        "timezone",
      ].sort(),
    );
  });

  it("requires the summit above the base", () => {
    const r = parseMountainForm(
      form({ ...jay, summit_elev_ft: "1815" }),
      ADAPTERS,
    );
    expect(r).toEqual({
      ok: false,
      errors: { summit_elev_ft: "The summit must be higher than the base." },
    });
  });
});

describe("parseInviteForm", () => {
  it("lowercases the email and defaults to member", () => {
    expect(parseInviteForm(form({ email: " Friend@Example.COM " }))).toEqual({
      ok: true,
      value: { email: "friend@example.com", role: "member" },
    });
  });

  it("allows admin but not owner", () => {
    expect(parseInviteForm(form({ email: "a@b.co", role: "admin" })).ok).toBe(
      true,
    );
    expect(parseInviteForm(form({ email: "a@b.co", role: "owner" }))).toEqual({
      ok: false,
      errors: { role: "Pick member or admin." },
    });
  });

  it("rejects a bad email", () => {
    expect(parseInviteForm(form({ email: "nope" })).ok).toBe(false);
  });
});
