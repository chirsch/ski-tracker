/** Who can read a member's ski days and season stats. */
export type Visibility = "private" | "friends" | "members";

export const DEFAULT_VISIBILITY: Visibility = "friends";

export const VISIBILITY_OPTIONS: {
  value: Visibility;
  label: string;
  hint: string;
}[] = [
  { value: "private", label: "Just me", hint: "Nobody else sees your days." },
  {
    value: "friends",
    label: "Friends",
    hint: "Friends see your days, ratings and notes.",
  },
  {
    value: "members",
    label: "All members",
    hint: "Everyone in the app sees your days.",
  },
];

export function parseVisibility(
  value: FormDataEntryValue | null | undefined,
): Visibility | null {
  return value === "private" || value === "friends" || value === "members"
    ? value
    : null;
}

export interface FriendshipRow {
  requester: string;
  addressee: string;
  status: "pending" | "accepted";
  created_at: string;
}

export interface Person {
  userId: string;
  name: string;
}

export interface FriendLists {
  friends: Person[];
  /** Requests other members sent to you. */
  incoming: Person[];
  /** Requests you sent that are still pending. */
  outgoing: Person[];
}

/** Sorts the caller's friendship rows into friends and pending requests. */
export function friendLists(
  rows: FriendshipRow[],
  names: { user_id: string; display_name: string }[],
  me: string,
): FriendLists {
  const nameOf = new Map(names.map((n) => [n.user_id, n.display_name.trim()]));
  const person = (id: string): Person => ({
    userId: id,
    name: nameOf.get(id) || "Unnamed member",
  });
  const byName = (a: Person, b: Person) =>
    a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId);
  const out: FriendLists = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    if (r.requester !== me && r.addressee !== me) continue;
    const other = r.requester === me ? r.addressee : r.requester;
    if (r.status === "accepted") out.friends.push(person(other));
    else if (r.addressee === me) out.incoming.push(person(other));
    else out.outgoing.push(person(other));
  }
  out.friends.sort(byName);
  out.incoming.sort(byName);
  out.outgoing.sort(byName);
  return out;
}

export type Relation = "self" | "friend" | "incoming" | "outgoing" | "none";

/** How the caller relates to another member, from their friendship rows. */
export function relationTo(
  userId: string,
  rows: FriendshipRow[],
  me: string,
): Relation {
  if (userId === me) return "self";
  const r = rows.find(
    (f) =>
      (f.requester === me && f.addressee === userId) ||
      (f.addressee === me && f.requester === userId),
  );
  if (!r) return "none";
  if (r.status === "accepted") return "friend";
  return r.addressee === me ? "incoming" : "outgoing";
}

export const SEARCH_MAX = 40;

/** Cleans a name search: trimmed, single-spaced, at most 40 characters. */
export function cleanSearch(value: unknown): string {
  return String(Array.isArray(value) ? (value[0] ?? "") : (value ?? ""))
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, SEARCH_MAX);
}

/**
 * Members whose display name contains every word of the query (case and
 * accents ignored), best match first: names starting with the query, then
 * alphabetical. The caller is left out.
 */
export function searchMembers(
  names: { user_id: string; display_name: string }[],
  query: string,
  me: string,
  limit = 20,
): Person[] {
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const q = fold(query.trim());
  if (!q) return [];
  const words = q.split(/\s+/);
  return names
    .filter((n) => n.user_id !== me)
    .map((n) => ({ n, f: fold(n.display_name) }))
    .filter(({ f }) => words.every((w) => f.includes(w)))
    .sort(
      (a, b) =>
        Number(b.f.startsWith(q)) - Number(a.f.startsWith(q)) ||
        a.n.display_name.localeCompare(b.n.display_name),
    )
    .slice(0, limit)
    .map(({ n }) => ({ userId: n.user_id, name: n.display_name.trim() }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUserId(value: unknown): string | null {
  const s = String(value ?? "");
  return UUID.test(s) ? s.toLowerCase() : null;
}
