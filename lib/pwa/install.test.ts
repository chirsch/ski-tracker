import { describe, expect, it } from "vitest";
import {
  INSTALL_HINT_SNOOZE_MS,
  installHintKind,
  isIosSafari,
  wasDismissedRecently,
} from "./install";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

const NOW = Date.UTC(2026, 10, 29);
const base = {
  userAgent: ANDROID_CHROME,
  maxTouchPoints: 5,
  standalone: false,
  mobile: true,
  canPrompt: false,
  dismissedAt: null,
  now: NOW,
};

describe("isIosSafari", () => {
  it("spots Safari on iPhone and iPad, not other iOS browsers or Macs", () => {
    expect(isIosSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIosSafari(IPAD_DESKTOP_UA, 5)).toBe(true);
    expect(isIosSafari(IPAD_DESKTOP_UA, 0)).toBe(false);
    expect(isIosSafari(IPHONE_CHROME)).toBe(false);
    expect(isIosSafari(ANDROID_CHROME)).toBe(false);
  });
});

describe("wasDismissedRecently", () => {
  it("snoozes for 30 days", () => {
    expect(wasDismissedRecently(null, NOW)).toBe(false);
    expect(wasDismissedRecently("junk", NOW)).toBe(false);
    expect(wasDismissedRecently(String(NOW - 1000), NOW)).toBe(true);
    expect(
      wasDismissedRecently(String(NOW - INSTALL_HINT_SNOOZE_MS), NOW),
    ).toBe(false);
  });
});

describe("installHintKind", () => {
  it("offers Chrome's prompt when it's available", () => {
    expect(installHintKind({ ...base, canPrompt: true })).toBe("prompt");
  });

  it("gives iOS Safari the Share steps", () => {
    expect(installHintKind({ ...base, userAgent: IPHONE_SAFARI })).toBe("ios");
  });

  it("stays quiet without a way to install", () => {
    expect(installHintKind(base)).toBeNull();
    expect(installHintKind({ ...base, userAgent: IPHONE_CHROME })).toBeNull();
  });

  it("stays quiet on desktop, once installed, or after a dismissal", () => {
    expect(
      installHintKind({ ...base, canPrompt: true, mobile: false }),
    ).toBeNull();
    expect(
      installHintKind({ ...base, canPrompt: true, standalone: true }),
    ).toBeNull();
    expect(
      installHintKind({
        ...base,
        canPrompt: true,
        dismissedAt: String(NOW - 60_000),
      }),
    ).toBeNull();
  });
});
