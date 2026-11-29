import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  parseSettingsForm,
  parseUnsubscribeToken,
  settingsFromRow,
  settingsToRow,
  telegramStartUrl,
} from "./settings";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("alert settings", () => {
  it("uses the defaults when there is no row", () => {
    expect(settingsFromRow(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("reads numeric strings from the database and writes them back", () => {
    const s = settingsFromRow({
      storm_enabled: false,
      storm_min_in: "8",
      powder_enabled: true,
      powder_min_in: "3",
      quiet_hours: false,
    });
    expect(s).toEqual({
      stormEnabled: false,
      stormMinIn: 8,
      powderEnabled: true,
      powderMinIn: 3,
      quietHours: false,
    });
    expect(settingsToRow(s).storm_min_in).toBe(8);
  });

  it("parses the form; unchecked boxes are off", () => {
    expect(
      parseSettingsForm(
        form({ storm_enabled: "on", storm_min_in: "10", powder_min_in: "2" }),
      ),
    ).toEqual({
      ok: true,
      settings: {
        stormEnabled: true,
        stormMinIn: 10,
        powderEnabled: false,
        powderMinIn: 2,
        quietHours: false,
      },
    });
  });

  it("refuses amounts that aren't offered", () => {
    expect(
      parseSettingsForm(form({ storm_min_in: "7", powder_min_in: "4" })).ok,
    ).toBe(false);
    expect(parseSettingsForm(form({ storm_min_in: "6" })).ok).toBe(false);
  });

  it("builds the Telegram start link", () => {
    expect(telegramStartUrl("@SkiAlertsBot", "abc123")).toBe(
      "https://t.me/SkiAlertsBot?start=abc123",
    );
  });

  it("accepts only UUID unsubscribe tokens", () => {
    expect(parseUnsubscribeToken("11111111-2222-3333-4444-55555555AAAA")).toBe(
      "11111111-2222-3333-4444-55555555aaaa",
    );
    expect(parseUnsubscribeToken("nope")).toBeNull();
    expect(parseUnsubscribeToken(null)).toBeNull();
  });
});
