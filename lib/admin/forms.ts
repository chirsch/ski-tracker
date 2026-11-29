/**
 * Validation for the admin forms. Plain functions so they can be unit tested;
 * the database checks the same rules again (constraints and RLS).
 */

export type FieldErrors = Record<string, string>;
export type Parsed<T> =
  { ok: true; value: T } | { ok: false; errors: FieldErrors };

export type MountainInput = {
  slug: string;
  name: string;
  region: string;
  state: string;
  lat: number;
  lon: number;
  base_elev_ft: number;
  summit_elev_ft: number;
  timezone: string;
  conditions_url: string;
  tickets_url: string | null;
  adapter: string;
};

export type InviteRole = "member" | "admin";
export type InviteInput = { email: string; role: InviteRole };

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Source = { get(name: string): unknown };

function text(src: Source, name: string): string {
  const v = src.get(name);
  return typeof v === "string" ? v.trim() : "";
}

/** "Mount Snow" -> "mount-snow"; accents and punctuation are dropped. */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function number(
  src: Source,
  name: string,
  errors: FieldErrors,
  opts: { min: number; max: number; integer?: boolean; label: string },
): number {
  const raw = text(src, name).replace(/,/g, "");
  const n = raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(n)) {
    errors[name] = `Enter the ${opts.label}.`;
  } else if (opts.integer && !Number.isInteger(n)) {
    errors[name] = `Use a whole number of feet.`;
  } else if (n < opts.min || n > opts.max) {
    errors[name] = `Must be between ${opts.min} and ${opts.max}.`;
  }
  return n;
}

export function parseMountainForm(
  src: Source,
  adapters: readonly string[],
): Parsed<MountainInput> {
  const errors: FieldErrors = {};

  const name = text(src, "name");
  if (!name) errors.name = "Enter a name.";

  const slug = text(src, "slug").toLowerCase() || slugify(name);
  if (!SLUG_RE.test(slug) && (name || text(src, "slug")))
    errors.slug = "Use lowercase letters, numbers and single dashes.";

  const region = text(src, "region") || "Northeast";
  const state = text(src, "state").toUpperCase();
  if (!/^[A-Z]{2}$/.test(state))
    errors.state = "Use the two-letter code, like VT.";

  const lat = number(src, "lat", errors, {
    min: -90,
    max: 90,
    label: "latitude",
  });
  const lon = number(src, "lon", errors, {
    min: -180,
    max: 180,
    label: "longitude",
  });
  const base = number(src, "base_elev_ft", errors, {
    min: -500,
    max: 30000,
    integer: true,
    label: "base elevation",
  });
  const summit = number(src, "summit_elev_ft", errors, {
    min: -500,
    max: 30000,
    integer: true,
    label: "summit elevation",
  });
  if (!errors.base_elev_ft && !errors.summit_elev_ft && summit <= base)
    errors.summit_elev_ft = "The summit must be higher than the base.";

  const timezone = text(src, "timezone") || "America/New_York";
  if (!isTimeZone(timezone))
    errors.timezone = "Use an IANA time zone, like America/New_York.";

  const conditions_url = text(src, "conditions_url");
  if (!isHttpUrl(conditions_url))
    errors.conditions_url = "Enter the full conditions page URL.";

  const ticketsRaw = text(src, "tickets_url");
  if (ticketsRaw && !isHttpUrl(ticketsRaw))
    errors.tickets_url = "Enter a full URL or leave it blank.";

  const adapter = text(src, "adapter");
  if (!adapters.includes(adapter)) errors.adapter = "Pick a site adapter.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      slug,
      name,
      region,
      state,
      lat,
      lon,
      base_elev_ft: base,
      summit_elev_ft: summit,
      timezone,
      conditions_url,
      tickets_url: ticketsRaw || null,
      adapter,
    },
  };
}

export function parseInviteForm(src: Source): Parsed<InviteInput> {
  const email = text(src, "email").toLowerCase();
  const role = text(src, "role") || "member";
  const errors: FieldErrors = {};
  if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
  if (role !== "member" && role !== "admin")
    errors.role = "Pick member or admin.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { email, role: role as InviteRole } };
}
