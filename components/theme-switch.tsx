"use client";

import { useSyncExternalStore } from "react";
import {
  readTheme,
  setTheme,
  THEME_CHANGE_EVENT,
  type ThemePreference,
} from "@/lib/theme";

const OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  {
    value: "system",
    label: "System",
    icon: "M4 5h16v11H4zM9 20h6M12 16v4",
  },
  {
    value: "light",
    label: "Light",
    icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  },
  {
    value: "dark",
    label: "Dark",
    icon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z",
  },
];

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
}

/**
 * System / Light / Dark, as a three-way segmented control. Sits in the
 * Account menu on wide screens and the More sheet on phones.
 */
export function ThemeSwitch({ size = "sm" }: { size?: "sm" | "lg" }) {
  // null on the server: the saved choice is only known in the browser.
  const current = useSyncExternalStore<ThemePreference | null>(
    subscribe,
    readTheme,
    () => null,
  );
  const pad = size === "lg" ? "py-2" : "py-1";
  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      className="grid grid-cols-3 gap-0.5 rounded-xl bg-black/[0.05] p-0.5 dark:bg-white/[0.07]"
    >
      {OPTIONS.map((o) => {
        const on = current === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setTheme(o.value)}
            className={`flex items-center justify-center gap-1.5 rounded-[10px] px-2 ${pad} text-xs transition-colors ${
              on
                ? "bg-background font-medium text-foreground shadow-sm dark:bg-white/15"
                : "text-black/60 hover:text-foreground dark:text-white/60"
            }`}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-3.5"
            >
              <path d={o.icon} />
            </svg>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
