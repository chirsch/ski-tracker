// Time zone helpers built on Intl only (works in Node, Deno and browsers).

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Offset of `timeZone` from UTC at instant `utcMs`, in milliseconds. */
function tzOffsetMs(utcMs: number, timeZone: string): number {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, fmt);
  }
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(
    p.year!,
    p.month! - 1,
    p.day!,
    p.hour!,
    p.minute!,
    p.second!,
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Converts a wall-clock time in `timeZone` to a UTC Date. */
export function zonedTimeToUtc(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let ts = guess - tzOffsetMs(guess, timeZone);
  // Re-check once so times next to a DST switch land on the right offset.
  const second = guess - tzOffsetMs(ts, timeZone);
  if (second !== ts) ts = second;
  return new Date(ts);
}

/**
 * Parses ORDA-style local times such as "9:00 AM , November 29, 2026"
 * (also "November 29, 2026 9:00 AM") into an ISO UTC string. Returns null if
 * the text doesn't contain a recognisable date and time.
 */
export function parseLocalDateTime(
  textValue: string | null,
  timeZone: string,
): string | null {
  if (!textValue) return null;
  const t = textValue.replace(/\s+/g, " ");
  const time = /(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]\.?/.exec(t);
  const date = /([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(t);
  if (!time || !date) return null;
  const month = MONTHS[date[1]!.toLowerCase()];
  if (!month) return null;
  let hour = Number(time[1]) % 12;
  if (time[3]!.toLowerCase() === "p") hour += 12;
  return zonedTimeToUtc(
    Number(date[3]),
    month,
    Number(date[2]),
    hour,
    Number(time[2]),
    timeZone,
  ).toISOString();
}

/** The UTC instant local midnight starts `date` (`YYYY-MM-DD`) in `timeZone`. */
export function startOfLocalDay(date: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return zonedTimeToUtc(y!, m!, d!, 0, 0, timeZone);
}
