import { describe, expect, it } from "vitest";
import {
  cleanSearch,
  friendLists,
  parseUserId,
  parseVisibility,
  relationTo,
  searchMembers,
  type FriendshipRow,
} from "./friends";

const ME = "00000000-0000-0000-0000-000000000001";
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";
const D = "00000000-0000-0000-0000-00000000000d";

const rows: FriendshipRow[] = [
  { requester: ME, addressee: A, status: "accepted", created_at: "" },
  { requester: B, addressee: ME, status: "pending", created_at: "" },
  { requester: ME, addressee: C, status: "pending", created_at: "" },
];
const names = [
  { user_id: ME, display_name: "Chris" },
  { user_id: A, display_name: "Zoë Alpine" },
  { user_id: B, display_name: "Ben" },
  { user_id: D, display_name: "Alpine Annie" },
];

describe("friendLists", () => {
  it("sorts rows into friends, incoming and outgoing", () => {
    const l = friendLists(rows, names, ME);
    expect(l.friends).toEqual([{ userId: A, name: "Zoë Alpine" }]);
    expect(l.incoming).toEqual([{ userId: B, name: "Ben" }]);
    expect(l.outgoing).toEqual([{ userId: C, name: "Unnamed member" }]);
  });

  it("ignores rows between other people", () => {
    const l = friendLists(
      [{ requester: A, addressee: B, status: "accepted", created_at: "" }],
      names,
      ME,
    );
    expect(l.friends).toEqual([]);
  });
});

describe("relationTo", () => {
  it("names each relation", () => {
    expect(relationTo(ME, rows, ME)).toBe("self");
    expect(relationTo(A, rows, ME)).toBe("friend");
    expect(relationTo(B, rows, ME)).toBe("incoming");
    expect(relationTo(C, rows, ME)).toBe("outgoing");
    expect(relationTo(D, rows, ME)).toBe("none");
  });
});

describe("searchMembers", () => {
  it("matches every word, ignoring case and accents, prefix first", () => {
    expect(searchMembers(names, "alpine", ME).map((p) => p.name)).toEqual([
      "Alpine Annie",
      "Zoë Alpine",
    ]);
    expect(searchMembers(names, "zoe alp", ME).map((p) => p.userId)).toEqual([
      A,
    ]);
  });

  it("leaves out the caller and empty queries", () => {
    expect(searchMembers(names, "chris", ME)).toEqual([]);
    expect(searchMembers(names, "  ", ME)).toEqual([]);
  });

  it("caps the results", () => {
    expect(searchMembers(names, "e", ME, 1)).toHaveLength(1);
  });
});

describe("parsers", () => {
  it("cleans the search box", () => {
    expect(cleanSearch("  Ben   S ")).toBe("Ben S");
    expect(cleanSearch(["a", "b"])).toBe("a");
    expect(cleanSearch(undefined)).toBe("");
    expect(cleanSearch("x".repeat(60))).toHaveLength(40);
  });

  it("accepts only known visibilities", () => {
    expect(parseVisibility("members")).toBe("members");
    expect(parseVisibility("everyone")).toBeNull();
    expect(parseVisibility(null)).toBeNull();
  });

  it("accepts only uuids", () => {
    expect(parseUserId(A.toUpperCase())).toBe(A);
    expect(parseUserId("1; drop table")).toBeNull();
  });
});
