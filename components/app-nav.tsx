"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SignOutButton } from "./sign-out-button";
import { ThemeSwitch } from "./theme-switch";

/** One place in the app the nav links to. */
export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  short?: string;
  icon: IconName;
  /** A count shown as a badge, such as access requests waiting. */
  badge?: number;
}

type IconName =
  | "mountains"
  | "planner"
  | "season"
  | "friends"
  | "challenges"
  | "alerts"
  | "admin"
  | "more";

const PATHS: Record<IconName, ReactNode> = {
  mountains: <path d="M3 19 9.5 8l4 6.5L16 11l5 8Z" />,
  planner: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  season: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  friends: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.8-3.3 3.2-5 6-5s5.2 1.7 6 5M16 5.2a3 3 0 0 1 0 5.6M18.5 14.4c1.3.8 2.1 2.4 2.5 4.6" />
    </>
  ),
  challenges: (
    <path d="M7 4h10v4a5 5 0 0 1-10 0ZM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
  ),
  alerts: (
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15ZM10 20.5a2 2 0 0 0 4 0" />
  ),
  admin: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="18.5" cy="12" r="1.3" />
    </>
  ),
};

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-black tabular-nums">
      {n}
      <span className="sr-only"> waiting</span>
    </span>
  );
}

/** The mountain list and mountain pages count as one place. */
export function isActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/m/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Closes on Escape, a click outside, or moving to another page. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, close]);
  return ref;
}

/** The account button: email, the secondary pages and Sign out. Wide screens. */
function AccountMenu({
  email,
  items,
  pathname,
}: {
  email: string;
  items: readonly NavItem[];
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setOpen(false);
  }
  const ref = useDismiss(open, () => setOpen(false));
  const waiting = items.reduce((a, i) => a + (i.badge ?? 0), 0);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-full border border-black/10 py-1 pr-2.5 pl-1 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
      >
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-emerald-500 text-xs font-semibold text-white uppercase"
        >
          {email.charAt(0)}
        </span>
        <span>Account</span>
        <Badge n={waiting} />
      </button>
      {open && (
        <div className="nav-pop absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-2xl border border-black/10 bg-background p-1.5 shadow-xl dark:border-white/15">
          <p className="truncate px-3 py-2 text-xs text-black/55 dark:text-white/55">
            {email}
          </p>
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={isActive(i.href, pathname) ? "page" : undefined}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-black/5 aria-[current=page]:font-semibold dark:hover:bg-white/10"
            >
              <Icon name={i.icon} className="size-4 opacity-70" />
              {i.label}
              <Badge n={i.badge} />
            </Link>
          ))}
          <div className="mt-1 border-t border-black/10 px-1.5 pt-2 pb-1 dark:border-white/10">
            <p className="px-1.5 pb-1.5 text-xs text-black/55 dark:text-white/55">
              Appearance
            </p>
            <ThemeSwitch />
          </div>
          <div className="mt-1 border-t border-black/10 px-1.5 pt-2 pb-1 dark:border-white/10">
            <SignOutButton />
          </div>
        </div>
      )}
    </div>
  );
}

/** "More" on phones: a sheet that slides up with the secondary pages. */
function MoreSheet({
  email,
  items,
  pathname,
  onClose,
}: {
  email: string;
  items: readonly NavItem[];
  pathname: string;
  onClose: () => void;
}) {
  const ref = useDismiss(true, onClose);
  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div aria-hidden className="nav-fade absolute inset-0 bg-black/40" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="More"
        className="nav-sheet absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-black/10 bg-background px-3 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:border-white/15"
      >
        <div
          aria-hidden
          className="mx-auto mb-2 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20"
        />
        <p className="truncate px-3 pb-2 text-xs text-black/55 dark:text-white/55">
          Signed in as {email}
        </p>
        <ul className="space-y-0.5">
          {items.map((i) => (
            <li key={i.href}>
              <Link
                href={i.href}
                onClick={onClose}
                aria-current={isActive(i.href, pathname) ? "page" : undefined}
                className="flex items-center gap-3 rounded-2xl px-3 py-3 text-base hover:bg-black/5 aria-[current=page]:bg-black/5 aria-[current=page]:font-semibold dark:hover:bg-white/10 dark:aria-[current=page]:bg-white/10"
              >
                <Icon name={i.icon} className="size-5 opacity-70" />
                {i.label}
                <Badge n={i.badge} />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-2 border-t border-black/10 px-3 pt-3 dark:border-white/10">
          <p className="pb-2 text-xs text-black/55 dark:text-white/55">
            Appearance
          </p>
          <ThemeSwitch size="lg" />
        </div>
        <div className="mt-2 border-t border-black/10 px-3 pt-3 dark:border-white/10">
          <SignOutButton />
        </div>
      </div>
    </div>
  );
}

/**
 * Signed-in navigation. Wide screens: the main pages as links in the header
 * and the rest under an Account menu. Phones: the header keeps only the
 * name, and a tab bar at the bottom holds the main pages plus More, which
 * slides up a sheet with the rest and Sign out.
 */
export function AppNav({
  email,
  primary,
  secondary,
}: {
  email: string;
  /** Pages in the header and the tab bar. Keep to four for the tab bar. */
  primary: readonly NavItem[];
  /** Pages under Account and More. */
  secondary: readonly NavItem[];
}) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const moreActive = secondary.some((i) => isActive(i.href, pathname));
  const waiting = secondary.reduce((a, i) => a + (i.badge ?? 0), 0);

  return (
    <>
      <div className="hidden items-center gap-1 text-sm md:flex">
        {primary.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={isActive(i.href, pathname) ? "page" : undefined}
            className="rounded-full px-3 py-1.5 text-black/65 hover:bg-black/5 hover:text-foreground aria-[current=page]:bg-black/[0.06] aria-[current=page]:font-medium aria-[current=page]:text-foreground dark:text-white/65 dark:hover:bg-white/10 dark:aria-[current=page]:bg-white/10"
          >
            {i.label}
          </Link>
        ))}
        <div className="ml-2">
          <AccountMenu email={email} items={secondary} pathname={pathname} />
        </div>
      </div>

      <nav
        aria-label="Main"
        className="app-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden dark:border-white/10"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {primary.map((i) => {
            const active = isActive(i.href, pathname);
            return (
              <li key={i.href}>
                <Link
                  href={i.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] ${
                    active
                      ? "font-semibold text-foreground"
                      : "text-black/50 dark:text-white/50"
                  }`}
                >
                  <span
                    className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${
                      active
                        ? "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                        : ""
                    }`}
                  >
                    <Icon name={i.icon} className="size-[22px]" />
                  </span>
                  {i.short ?? i.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(true)}
              className={`flex w-full flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] ${
                moreActive
                  ? "font-semibold text-foreground"
                  : "text-black/50 dark:text-white/50"
              }`}
            >
              <span
                className={`relative grid h-7 w-12 place-items-center rounded-full ${
                  moreActive
                    ? "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                    : ""
                }`}
              >
                <Icon name="more" className="size-[22px]" />
                {waiting > 0 && (
                  <span className="absolute top-0 right-2 size-2 rounded-full bg-amber-500" />
                )}
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>
      {more && (
        <MoreSheet
          email={email}
          items={secondary}
          pathname={pathname}
          onClose={() => setMore(false)}
        />
      )}
    </>
  );
}
