export const NAME_MAX = 40;

export interface FriendTotal {
  userId: string;
  name: string;
  isMe: boolean;
  days: number;
  mountains: number;
}

/**
 * Days per member this season, most first (ties: you first, then by name).
 * Members without a display name show as "Friend", numbered when there are
 * several.
 */
export function friendTotals(
  days: { user_id: string; mountain_id: number; day: string }[],
  names: { user_id: string; display_name: string }[],
  me: string,
): FriendTotal[] {
  const nameOf = new Map(names.map((n) => [n.user_id, n.display_name.trim()]));
  const byUser = new Map<
    string,
    { days: Set<string>; mountains: Set<number> }
  >();
  for (const d of days) {
    const e = byUser.get(d.user_id) ?? {
      days: new Set(),
      mountains: new Set(),
    };
    e.days.add(d.day);
    e.mountains.add(d.mountain_id);
    byUser.set(d.user_id, e);
  }
  const rows = [...byUser].map(([userId, e]) => ({
    userId,
    name: userId === me ? "You" : (nameOf.get(userId) ?? ""),
    isMe: userId === me,
    days: e.days.size,
    mountains: e.mountains.size,
  }));
  rows.sort(
    (a, b) =>
      b.days - a.days ||
      Number(b.isMe) - Number(a.isMe) ||
      a.name.localeCompare(b.name) ||
      a.userId.localeCompare(b.userId),
  );
  const unnamed = rows.filter((r) => !r.name);
  unnamed.forEach((r, i) => {
    r.name = unnamed.length > 1 ? `Friend ${i + 1}` : "Friend";
  });
  return rows;
}

/** Validates the display name form: 1 to 40 characters after trimming. */
export function parseDisplayName(
  value: FormDataEntryValue | null,
): { ok: true; name: string | null } | { ok: false; message: string } {
  const name = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name) return { ok: true, name: null };
  if (name.length > NAME_MAX)
    return { ok: false, message: `Keep it under ${NAME_MAX} characters.` };
  return { ok: true, name };
}
