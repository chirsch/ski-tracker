/** A member's morning digest choices (ski.digest_settings), with the database defaults. */
export type DigestSettings = {
  enabled: boolean;
  /** Days of the week to send, 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** Hour of the day to send, Eastern. */
  sendHour: number;
  /** Null means the mountains the member follows. */
  mountainIds: number[] | null;
  /** Skip the email when nothing is open and no snow is on the way. */
  skipQuiet: boolean;
};

/** Off until the member opts in; weekends at 7 AM once they do. */
export const DEFAULT_DIGEST: DigestSettings = {
  enabled: false,
  days: [0, 6],
  sendHour: 7,
  mountainIds: null,
  skipQuiet: true,
};

/** Monday first, the way people think of a week. */
export const WEEKDAYS: readonly {
  value: number;
  short: string;
  long: string;
}[] = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
  { value: 0, short: "Sun", long: "Sunday" },
];

/** Matches the database check (5 to 10 AM). */
export const HOUR_CHOICES = [5, 6, 7, 8, 9, 10] as const;

export type DigestRow = {
  enabled: boolean;
  days: number[];
  send_hour: number;
  mountain_ids: (number | string)[] | null;
  skip_quiet: boolean;
};

export function digestFromRow(
  row: DigestRow | null | undefined,
): DigestSettings {
  if (!row) return DEFAULT_DIGEST;
  return {
    enabled: row.enabled,
    days: [...row.days].map(Number).sort((a, b) => a - b),
    sendHour: Number(row.send_hour),
    mountainIds: row.mountain_ids ? row.mountain_ids.map(Number) : null,
    skipQuiet: row.skip_quiet,
  };
}

export function digestToRow(s: DigestSettings): DigestRow {
  return {
    enabled: s.enabled,
    days: s.days,
    send_hour: s.sendHour,
    mountain_ids: s.mountainIds,
    skip_quiet: s.skipQuiet,
  };
}

/** "7 AM". */
export function hourLabel(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

/** "Weekends", "Every day", "Weekdays" or "Mon, Wed, Sat". */
export function daysLabel(days: readonly number[]): string {
  const set = new Set(days);
  if (set.size === 7) return "Every day";
  if (set.size === 2 && set.has(0) && set.has(6)) return "Weekends";
  if (set.size === 5 && ![0, 6].some((d) => set.has(d))) return "Weekdays";
  return WEEKDAYS.filter((d) => set.has(d.value))
    .map((d) => d.short)
    .join(", ");
}

/**
 * Reads the digest form. Checkboxes are on when present. `which` is
 * "following" or "pick"; with "pick", `mountain` holds the ids.
 */
export function parseDigestForm(
  fd: FormData,
): { ok: true; settings: DigestSettings } | { ok: false; error: string } {
  const enabled = fd.get("enabled") === "on";
  const days = [
    ...new Set(
      fd
        .getAll("day")
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
    ),
  ].sort((a, b) => a - b);
  const sendHour = Number(fd.get("send_hour"));
  if (!(HOUR_CHOICES as readonly number[]).includes(sendHour)) {
    return { ok: false, error: "Pick a time from the list." };
  }
  if (enabled && days.length === 0) {
    return { ok: false, error: "Pick at least one day." };
  }
  let mountainIds: number[] | null = null;
  if (fd.get("which") === "pick") {
    mountainIds = [
      ...new Set(
        fd
          .getAll("mountain")
          .map((v) => Number(v))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    ].sort((a, b) => a - b);
    if (enabled && mountainIds.length === 0) {
      return { ok: false, error: "Pick at least one mountain." };
    }
    if (mountainIds.length > 50) {
      return { ok: false, error: "That's too many mountains." };
    }
  }
  return {
    ok: true,
    settings: {
      enabled,
      days,
      sendHour,
      mountainIds,
      skipQuiet: fd.get("skip_quiet") === "on",
    },
  };
}
