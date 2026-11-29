"use client";

import { useEffect, useState } from "react";
import {
  INSTALL_HINT_DISMISSED_KEY,
  installHintKind,
  type InstallHintKind,
} from "@/lib/pwa/install";
import {
  canPromptInstall,
  onInstallPromptChange,
  promptInstall,
} from "@/lib/pwa/install-prompt";

function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(INSTALL_HINT_DISMISSED_KEY);
  } catch {
    return null;
  }
}

function currentKind(): InstallHintKind {
  return installHintKind({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    mobile:
      window.matchMedia("(pointer: coarse)").matches &&
      window.matchMedia("(max-width: 820px)").matches,
    canPrompt: canPromptInstall(),
    dismissedAt: readDismissed(),
    now: Date.now(),
  });
}

/** A small, dismissible "Add to home screen" strip for phones. */
export function InstallHint() {
  const [kind, setKind] = useState<InstallHintKind>(null);

  useEffect(() => {
    const update = () => setKind(currentKind());
    update();
    return onInstallPromptChange(update);
  }, []);

  if (!kind) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(
        INSTALL_HINT_DISMISSED_KEY,
        String(Date.now()),
      );
    } catch {
      // Private mode: it just comes back next visit.
    }
    setKind(null);
  };

  return (
    <InstallHintView
      kind={kind}
      onInstall={async () => {
        if (await promptInstall()) setKind(null);
        else setKind(currentKind());
      }}
      onDismiss={dismiss}
    />
  );
}

export function InstallHintView({
  kind,
  onInstall,
  onDismiss,
}: {
  kind: Exclude<InstallHintKind, null>;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Install Ski Tracker"
      className="border-b border-black/10 bg-sky-50 text-sm dark:border-white/10 dark:bg-sky-950/50"
    >
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
        <p className="flex-1">
          {kind === "ios" ? (
            <>
              Add Ski Tracker to your home screen: tap{" "}
              <strong className="font-medium">Share</strong>, then{" "}
              <strong className="font-medium">Add to Home Screen</strong>.
            </>
          ) : (
            "Add Ski Tracker to your home screen for quick checks, even on a weak signal."
          )}
        </p>
        {kind === "prompt" && (
          <button
            type="button"
            onClick={onInstall}
            className="rounded-md bg-sky-700 px-2.5 py-1 font-medium text-white hover:bg-sky-800"
          >
            Install
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss install hint"
          className="rounded-md px-2 py-1 text-black/60 hover:bg-black/5 dark:text-white/60 dark:hover:bg-white/10"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
