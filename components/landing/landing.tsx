import Link from "next/link";
import type { ReactNode } from "react";
import { ClearOfflineData } from "@/components/pwa/clear-offline-data";

const muted = "text-black/60 dark:text-white/60";

/** Mountains the app tracks, by state. Keep in step with the mountain migrations. */
export const TRACKED_MOUNTAINS: readonly {
  state: string;
  mountains: readonly string[];
}[] = [
  {
    state: "Vermont",
    mountains: [
      "Bolton Valley",
      "Burke",
      "Jay Peak",
      "Killington",
      "Magic Mountain",
      "Mount Snow",
      "Okemo",
      "Pico",
      "Smugglers' Notch",
      "Stowe",
      "Stratton",
      "Sugarbush",
    ],
  },
  {
    state: "New Hampshire",
    mountains: [
      "Attitash",
      "Cannon",
      "Loon",
      "Mount Sunapee",
      "Waterville Valley",
      "Wildcat",
    ],
  },
  {
    state: "New York",
    mountains: ["Belleayre", "Gore", "Hunter", "Whiteface"],
  },
  { state: "Maine", mountains: ["Saddleback", "Sugarloaf", "Sunday River"] },
];

export const MOUNTAIN_COUNT = TRACKED_MOUNTAINS.reduce(
  (n, s) => n + s.mountains.length,
  0,
);

type Feature = { title: string; body: string; icon: ReactNode };

/** Simple 24px stroke icons, drawn in currentColor. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-6 w-6"
    >
      {children}
    </svg>
  );
}

export const FEATURES: readonly Feature[] = [
  {
    title: "Every mountain at a glance",
    body: "Lifts and trails open, base depth, new snow and temperatures for each mountain, refreshed every hour. Filter by Epic, Ikon or Indy Pass and pin your favorites.",
    icon: (
      <Icon>
        <path d="M3 20l6-11 4 7 3-5 5 9z" />
        <path d="M7.5 12.5l1.5-1 1.5 1" />
      </Icon>
    ),
  },
  {
    title: "Go-day score",
    body: "One number from 0 to 100 for whether today is worth the drive, built from fresh snow, terrain open, temperature, wind and the snow surface, with the reasons spelled out.",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 12l4-3" />
        <path d="M12 7v1M7 12h1M16 12h1" />
      </Icon>
    ),
  },
  {
    title: "Forecast and storm warnings",
    body: "A multi-day forecast for each mountain's base and summit, plus National Weather Service winter storm alerts when they're in effect.",
    icon: (
      <Icon>
        <path d="M7 17a4 4 0 1 1 .8-7.9A5 5 0 0 1 17.5 10 3.5 3.5 0 0 1 17 17z" />
        <path d="M9 20.5h.01M13 20.5h.01M17 20.5h.01" />
      </Icon>
    ),
  },
  {
    title: "History and what changed",
    body: "Charts of base depth, snowfall and open terrain over the week, the month or the season, side by side with last season, and a list of what opened or closed since yesterday.",
    icon: (
      <Icon>
        <path d="M4 19h16" />
        <path d="M4 15l4-4 4 3 7-7" />
      </Icon>
    ),
  },
  {
    title: "Weekend planner",
    body: "Compare mountains side by side for the days ahead and see which one comes out on top.",
    icon: (
      <Icon>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M9 3v4M15 3v4" />
      </Icon>
    ),
  },
  {
    title: "Storm, powder and trail alerts",
    body: "Get an email or a Telegram message when a storm is headed for the mountains you follow, on a powder morning, or when a trail you follow opens.",
    icon: (
      <Icon>
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </Icon>
    ),
  },
  {
    title: "Webcams in one place",
    body: "Each mountain's webcams are linked from its page, so you can check the base area before you leave.",
    icon: (
      <Icon>
        <rect x="3" y="7" width="13" height="10" rx="2" />
        <path d="M16 11l5-3v8l-5-3" />
      </Icon>
    ),
  },
  {
    title: "Your season, logged",
    body: "Log your ski days and see your season in graphs. Friends on Ski Tracker can see where everyone's been skiing.",
    icon: (
      <Icon>
        <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" />
      </Icon>
    ),
  },
  {
    title: "On your phone",
    body: "Add it to your home screen and it opens like an app. The last report you loaded still shows when the lodge Wi-Fi doesn't.",
    icon: (
      <Icon>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M11 18h2" />
      </Icon>
    ),
  },
];

function SignUpButtons({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href="/signup"
        className={
          dark
            ? "rounded-lg bg-white px-5 py-2.5 font-semibold text-[#12304f] shadow-sm hover:bg-sky-50"
            : "rounded-lg bg-[#12304f] px-5 py-2.5 font-semibold text-white shadow-sm hover:bg-[#1b4470] dark:bg-sky-200 dark:text-[#12304f] dark:hover:bg-sky-100"
        }
      >
        Request access
      </Link>
      <Link
        href="/login"
        className={
          dark
            ? "rounded-lg px-4 py-2.5 font-medium text-white ring-1 ring-white/40 hover:bg-white/10"
            : "rounded-lg px-4 py-2.5 font-medium ring-1 ring-black/20 hover:bg-black/5 dark:ring-white/25 dark:hover:bg-white/10"
        }
      >
        Sign in
      </Link>
    </div>
  );
}

/** A made-up dashboard card, so visitors can see what the app shows. */
function PreviewCard() {
  const stat = (label: string, value: string) => (
    <div>
      <dt className="text-[0.65rem] tracking-wide text-white/60 uppercase">
        {label}
      </dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
  return (
    <figure className="w-full max-w-sm">
      <div className="rounded-xl bg-white/10 p-4 shadow-lg ring-1 ring-white/20 backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-semibold">Whiteface</p>
            <p className="text-xs text-white/60">NY · updated 12 min ago</p>
          </div>
          <span className="rounded-full bg-emerald-400/90 px-2.5 py-1 text-xs font-bold text-emerald-950">
            Go day 82
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3">
          {stat("Lifts", "9 / 11")}
          {stat("Trails", "71 / 90")}
          {stat("Base", '24–40"')}
          {stat("New 24h", '7"')}
          {stat("Summit", "14°F")}
          {stat("Wind", "8 mph")}
        </dl>
        <div
          className="mt-4 flex h-2 overflow-hidden rounded-full bg-white/10"
          aria-hidden="true"
        >
          <span className="w-[30%] bg-emerald-400" />
          <span className="w-[35%] bg-sky-400" />
          <span className="w-[14%] bg-zinc-100" />
        </div>
        <p className="mt-3 text-xs text-white/70">
          Fresh snow and most of the mountain open. Light wind.
        </p>
      </div>
      <figcaption className="mt-2 text-center text-xs text-white/50">
        Example card. Real numbers once you&apos;re in.
      </figcaption>
    </figure>
  );
}

export function Landing() {
  return (
    <div className="space-y-16">
      <ClearOfflineData />
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#0d2440] via-[#12304f] to-[#1d5a87] px-6 py-10 text-white sm:px-10 sm:py-14">
        <div className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
          <div className="space-y-5">
            <p className="text-sm font-medium tracking-wide text-sky-200 uppercase">
              {MOUNTAIN_COUNT} Northeast mountains, updated hourly
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              Know where the snow is before you drive.
            </h1>
            <p className="max-w-prose text-lg text-white/80">
              Ski Tracker checks every mountain&apos;s snow report and weather
              each hour and puts them side by side, so you can pick the best day
              and the best hill without opening {MOUNTAIN_COUNT} tabs.
            </p>
            <SignUpButtons dark />
          </div>
          <div className="flex justify-center md:justify-end">
            <PreviewCard />
          </div>
        </div>
      </section>

      <section aria-labelledby="features" className="space-y-6">
        <div className="space-y-2">
          <h2 id="features" className="text-2xl font-semibold">
            What you get
          </h2>
          <p className={`max-w-prose ${muted}`}>
            Everything the resort sites tell you, in one place, plus the history
            and the alerts they don&apos;t.
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li
              key={f.title}
              className="rounded-xl border border-black/10 p-5 dark:border-white/15"
            >
              <span className="inline-flex rounded-lg bg-sky-100 p-2 text-[#12304f] dark:bg-sky-900/40 dark:text-sky-200">
                {f.icon}
              </span>
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className={`mt-1 text-sm ${muted}`}>{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="mountains" className="space-y-6">
        <div className="space-y-2">
          <h2 id="mountains" className="text-2xl font-semibold">
            The mountains
          </h2>
          <p className={`max-w-prose ${muted}`}>
            {MOUNTAIN_COUNT} mountains across New England and New York, on the
            Epic, Ikon and Indy passes and the Ski3 trio.
          </p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRACKED_MOUNTAINS.map((s) => (
            <div key={s.state}>
              <h3
                className={`text-xs font-semibold tracking-wide uppercase ${muted}`}
              >
                {s.state}
              </h3>
              <ul className="mt-2 space-y-1">
                {s.mountains.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="join"
        className="space-y-4 rounded-2xl border border-black/10 px-6 py-8 sm:px-10 dark:border-white/15"
      >
        <h2 id="join" className="text-2xl font-semibold">
          Get on the list for the next storm
        </h2>
        <p className={`max-w-prose ${muted}`}>
          Ski Tracker is invite-only for now. Create an account and tell Chris
          who you are, and you&apos;ll get in as soon as the request is
          approved. Already invited? Use the email the invite went to and
          you&apos;ll go straight to the dashboard.
        </p>
        <SignUpButtons />
      </section>
    </div>
  );
}
