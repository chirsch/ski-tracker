/** A member's alert rules (ski.alert_settings), with the database defaults. */
export type AlertSettings = {
  stormEnabled: boolean;
  /** Forecast summit snowfall for a storm starting within 3 days. */
  stormMinIn: number;
  powderEnabled: boolean;
  /** New snow in the resort's 24-hour report. */
  powderMinIn: number;
  /** Hold alerts found 10 PM to 7 AM Eastern until 7 AM. */
  quietHours: boolean;
};

export const DEFAULT_SETTINGS: AlertSettings = {
  stormEnabled: true,
  stormMinIn: 6,
  powderEnabled: true,
  powderMinIn: 4,
  quietHours: true,
};

export const STORM_CHOICES = [2, 4, 6, 8, 10, 12, 18, 24] as const;
export const POWDER_CHOICES = [1, 2, 3, 4, 6, 8, 12] as const;

export type SettingsRow = {
  storm_enabled: boolean;
  storm_min_in: number | string;
  powder_enabled: boolean;
  powder_min_in: number | string;
  quiet_hours: boolean;
};

/** A settings row as read from the database (numerics may arrive as strings). */
export function settingsFromRow(
  row: SettingsRow | null | undefined,
): AlertSettings {
  if (!row) return DEFAULT_SETTINGS;
  return {
    stormEnabled: row.storm_enabled,
    stormMinIn: Number(row.storm_min_in),
    powderEnabled: row.powder_enabled,
    powderMinIn: Number(row.powder_min_in),
    quietHours: row.quiet_hours,
  };
}

export function settingsToRow(s: AlertSettings): SettingsRow {
  return {
    storm_enabled: s.stormEnabled,
    storm_min_in: s.stormMinIn,
    powder_enabled: s.powderEnabled,
    powder_min_in: s.powderMinIn,
    quiet_hours: s.quietHours,
  };
}

function inches(
  v: FormDataEntryValue | null,
  choices: readonly number[],
): number | null {
  if (typeof v !== "string") return null;
  const n = Number(v);
  return choices.includes(n) ? n : null;
}

/** Reads the Alerts form. Checkboxes are on when present. */
export function parseSettingsForm(
  fd: FormData,
): { ok: true; settings: AlertSettings } | { ok: false; error: string } {
  const stormMinIn = inches(fd.get("storm_min_in"), STORM_CHOICES);
  const powderMinIn = inches(fd.get("powder_min_in"), POWDER_CHOICES);
  if (stormMinIn === null || powderMinIn === null) {
    return { ok: false, error: "Pick an amount from the list." };
  }
  return {
    ok: true,
    settings: {
      stormEnabled: fd.get("storm_enabled") === "on",
      stormMinIn,
      powderEnabled: fd.get("powder_enabled") === "on",
      powderMinIn,
      quietHours: fd.get("quiet_hours") === "on",
    },
  };
}

/** The Telegram deep link that starts the bot with a one-time code. */
export function telegramStartUrl(botUsername: string, token: string): string {
  const bot = botUsername.replace(/^@/, "");
  return `https://t.me/${encodeURIComponent(bot)}?start=${encodeURIComponent(token)}`;
}

/** A valid-looking unsubscribe token (a UUID), or null. */
export function parseUnsubscribeToken(v: unknown): string | null {
  return typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
    ? v.toLowerCase()
    : null;
}
