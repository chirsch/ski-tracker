import Link from "next/link";
import type { ReactNode } from "react";
import { ClearOfflineData } from "@/components/pwa/clear-offline-data";

const muted = "text-black/55 dark:text-white/55";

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

const eyebrow = `text-[11px] font-medium tracking-[0.14em] uppercase ${muted}`;

function SignUpButtons() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href="/signup"
        className="rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 px-5 py-2.5 font-semibold text-white shadow-[0_8px_24px_-10px_rgb(14_165_233_/_0.8)] transition hover:brightness-110 active:scale-[0.98]"
      >
        Request access
      </Link>
      <Link
        href="/login"
        className="rounded-full border border-black/[0.1] bg-white/70 px-5 py-2.5 font-medium backdrop-blur-sm transition hover:bg-white dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
      >
        Sign in
      </Link>
    </div>
  );
}

/** Snow falling behind the hero, as on a mountain's page on a snowy day. */
function Snowfall() {
  // Rounded so the server's and the browser's style strings match.
  const rand = (i: number, k: number) => {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return Math.round((x - Math.floor(x)) * 1000) / 1000;
  };
  return (
    <div aria-hidden className="beta-snow pointer-events-none absolute inset-0">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(rand(i, 1) * 100).toFixed(1)}%`,
            width: `${(2 + rand(i, 2) * 4).toFixed(1)}px`,
            height: `${(2 + rand(i, 2) * 4).toFixed(1)}px`,
            animationDuration: `${(7 + rand(i, 3) * 9).toFixed(1)}s, ${(3 + rand(i, 4) * 3).toFixed(1)}s`,
            animationDelay: `${(-rand(i, 5) * 14).toFixed(1)}s, ${(-rand(i, 6) * 4).toFixed(1)}s`,
            opacity: (0.35 + rand(i, 7) * 0.5).toFixed(2),
          }}
        />
      ))}
    </div>
  );
}

/** A static go-day ring like the one on a mountain's page. */
function ExampleRing({ score }: { score: number }) {
  const size = 96;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="relative inline-grid shrink-0 place-items-center text-emerald-500 dark:text-emerald-400"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.15}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          className="beta-ring-glow"
        />
      </svg>
      <span className="text-center leading-none">
        <span className="block text-3xl font-semibold tracking-tight text-black dark:text-white">
          {score}
        </span>
        <span className="text-[10px] font-medium tracking-[0.14em] uppercase">
          Epic
        </span>
      </span>
    </div>
  );
}

/** A made-up mountain, drawn like the top of a mountain's page. */
function PreviewCard() {
  const tile = (
    label: string,
    value: string,
    fill: number | null,
    i: number,
  ) => (
    <div
      key={label}
      className="beta-tile rounded-2xl border border-black/[0.07] bg-white/70 p-3 backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.04]"
      style={{ animationDelay: `${300 + i * 60}ms` }}
    >
      <dt className={eyebrow}>{label}</dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
        {value}
      </dd>
      {fill != null && (
        <div
          aria-hidden
          className="mt-2 h-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]"
        >
          <div
            className="beta-meter h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-500"
            style={{ width: `${fill}%`, animationDelay: `${450 + i * 60}ms` }}
          />
        </div>
      )}
    </div>
  );
  return (
    <figure className="beta-enter w-full max-w-md">
      <div className="rounded-[24px] border border-black/[0.07] bg-white/60 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0_/_0.35)] backdrop-blur-md dark:border-white/[0.08] dark:bg-white/[0.04]">
        <div className="flex items-center gap-4">
          <ExampleRing score={82} />
          <div className="min-w-0 space-y-1.5">
            <p className="text-2xl font-semibold tracking-tight">Whiteface</p>
            <p className={`text-sm ${muted}`}>
              Northeast, NY · report updated 12 min ago
            </p>
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {["7″ new snow", "Most terrain open", "Light wind"].map(
                (t, i) => (
                  <li
                    key={t}
                    className="beta-chip rounded-full border border-black/[0.08] bg-white/70 px-2.5 py-0.5 dark:border-white/10 dark:bg-white/[0.06]"
                    style={{ animationDelay: `${600 + i * 90}ms` }}
                  >
                    <span
                      aria-hidden
                      className="text-emerald-600 dark:text-emerald-400"
                    >
                      ▲{" "}
                    </span>
                    {t}
                  </li>
                ),
              )}
            </ul>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2.5">
          {tile("Lifts", "9 / 11", 82, 0)}
          {tile("Trails", "71 / 90", 79, 1)}
          {tile("Base", "24–40″", null, 2)}
          {tile("Summit", "14°F · 8 mph", null, 3)}
        </dl>
      </div>
      <figcaption className={`mt-2 text-center text-xs ${muted}`}>
        Example. Real numbers once you&apos;re in.
      </figcaption>
    </figure>
  );
}

export function Landing() {
  return (
    <div className="space-y-20">
      <ClearOfflineData />
      <section
        className="relative isolate overflow-hidden rounded-[28px] border border-black/[0.07] px-6 py-10 sm:px-10 sm:py-14 dark:border-white/[0.08]"
        style={{ ["--glow" as string]: "16 185 129" }}
      >
        <div aria-hidden className="beta-aurora absolute inset-0 -z-10" />
        <Snowfall />
        <div className="grid items-center gap-10 md:grid-cols-[1.15fr_1fr]">
          <div className="space-y-5">
            <p className={eyebrow}>
              {MOUNTAIN_COUNT} Northeast mountains · updated hourly
            </p>
            <h1 className="beta-title text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Know where the snow is before you drive.
            </h1>
            <p className={`max-w-prose text-lg ${muted}`}>
              Ski Tracker checks every mountain&apos;s snow report and weather
              each hour and puts them side by side, so you can pick the best day
              and the best hill without opening {MOUNTAIN_COUNT} tabs.
            </p>
            <SignUpButtons />
          </div>
          <div className="flex justify-center md:justify-end">
            <PreviewCard />
          </div>
        </div>
      </section>

      <section aria-labelledby="features" className="space-y-6">
        <div className="space-y-2">
          <p className={eyebrow}>Features</p>
          <h2 id="features" className="text-3xl font-semibold tracking-tight">
            What you get
          </h2>
          <p className={`max-w-prose ${muted}`}>
            Everything the resort sites tell you, in one place, plus the history
            and the alerts they don&apos;t.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li
              key={f.title}
              className="rounded-2xl border border-black/[0.07] bg-white/60 p-5 transition hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-24px_rgb(0_0_0_/_0.35)] dark:border-white/[0.08] dark:bg-white/[0.03]"
            >
              <span className="inline-flex rounded-xl bg-gradient-to-br from-sky-400/15 to-emerald-400/15 p-2 text-sky-600 dark:text-sky-300">
                {f.icon}
              </span>
              <h3 className="mt-3 font-semibold tracking-tight">{f.title}</h3>
              <p className={`mt-1 text-sm ${muted}`}>{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="mountains" className="space-y-6">
        <div className="space-y-2">
          <p className={eyebrow}>Coverage</p>
          <h2 id="mountains" className="text-3xl font-semibold tracking-tight">
            The mountains
          </h2>
          <p className={`max-w-prose ${muted}`}>
            {MOUNTAIN_COUNT} mountains across New England and New York, on the
            Epic, Ikon and Indy passes and the Ski3 trio.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TRACKED_MOUNTAINS.map((s) => (
            <div
              key={s.state}
              className="rounded-2xl border border-black/[0.07] p-5 dark:border-white/[0.08]"
            >
              <h3 className={eyebrow}>
                {s.state}{" "}
                <span className="tabular-nums">· {s.mountains.length}</span>
              </h3>
              <ul className="mt-3 space-y-1.5">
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
        className="relative isolate overflow-hidden rounded-[28px] border border-black/[0.07] px-6 py-10 sm:px-10 dark:border-white/[0.08]"
        style={{ ["--glow" as string]: "14 165 233" }}
      >
        <div aria-hidden className="beta-aurora absolute inset-0 -z-10" />
        <div className="space-y-4">
          <h2 id="join" className="text-3xl font-semibold tracking-tight">
            Get on the list for the next storm
          </h2>
          <p className={`max-w-prose ${muted}`}>
            Ski Tracker is invite-only for now. Create an account and tell Chris
            who you are, and you&apos;ll get in as soon as the request is
            approved. Already invited? Use the email the invite went to and
            you&apos;ll go straight to the dashboard.
          </p>
          <SignUpButtons />
        </div>
      </section>
    </div>
  );
}
