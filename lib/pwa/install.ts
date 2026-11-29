/** Decides whether to show the "Add to home screen" hint, and which kind. */

export const INSTALL_HINT_DISMISSED_KEY = "ski.installHintDismissed";
/** A dismissed hint stays hidden this long. */
export const INSTALL_HINT_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

export type InstallHintKind = "ios" | "prompt" | null;

export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS reports itself as a Mac, but Macs have no touch screen.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** Safari on iOS. Other iOS browsers can add to the home screen too, but the steps differ. */
export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
  return (
    isIos(userAgent, maxTouchPoints) &&
    /Safari/.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(userAgent)
  );
}

export function wasDismissedRecently(
  stored: string | null,
  now: number,
): boolean {
  if (!stored) return false;
  const at = Number(stored);
  if (!Number.isFinite(at)) return false;
  return now - at < INSTALL_HINT_SNOOZE_MS;
}

export function installHintKind(opts: {
  userAgent: string;
  maxTouchPoints: number;
  /** Already running from the home screen. */
  standalone: boolean;
  /** A phone-sized touch screen. */
  mobile: boolean;
  /** Chrome offered an install prompt (beforeinstallprompt). */
  canPrompt: boolean;
  dismissedAt: string | null;
  now: number;
}): InstallHintKind {
  if (opts.standalone || !opts.mobile) return null;
  if (wasDismissedRecently(opts.dismissedAt, opts.now)) return null;
  if (opts.canPrompt) return "prompt";
  if (isIosSafari(opts.userAgent, opts.maxTouchPoints)) return "ios";
  return null;
}
