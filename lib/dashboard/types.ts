import type {
  CrowdEstimate,
  GoDayScore,
  NetOpenChange,
  SkiDatabase,
  TrailBreakdown,
} from "@ski/core";
import type { Freshness } from "./freshness";

type Ski = SkiDatabase["ski"];

export type LatestConditionsRow = Ski["Views"]["latest_conditions"]["Row"];
export type WeatherRow = Pick<
  Ski["Tables"]["weather_observations"]["Row"],
  "mountain_id" | "observed_at" | "temp_f" | "weather_code"
>;
export type ForecastRow = Pick<
  Ski["Tables"]["forecasts"]["Row"],
  | "mountain_id"
  | "fetched_at"
  | "forecast_date"
  | "hi_f"
  | "lo_f"
  | "snowfall_in"
  | "weather_code"
> &
  // Rows without an elevation are base rows.
  Partial<
    Pick<Ski["Tables"]["forecasts"]["Row"], "elevation" | "wind_max_mph">
  >;
export type TicketRow = Pick<
  Ski["Tables"]["ticket_prices"]["Row"],
  "mountain_id" | "ski_date" | "price_usd" | "product"
>;

export type TrailStatusRow = Pick<
  Ski["Tables"]["trail_status"]["Row"],
  "snapshot_id" | "name" | "difficulty" | "status" | "area"
>;

/** A mountain's last snapshot from before local midnight today. */
export type BaselineRow = Pick<
  Ski["Tables"]["condition_snapshots"]["Row"],
  "id" | "mountain_id" | "lifts_open" | "trails_open"
>;

export interface ForecastDay {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  hiF: number | null;
  loF: number | null;
  snowfallIn: number | null;
  weatherCode: number | null;
  /** Max wind: the summit's if there is a summit forecast, else the base's. */
  windMaxMph: number | null;
}

export interface CheapestTicket {
  priceUsd: number;
  /** Local calendar date the price is for, `YYYY-MM-DD`. */
  skiDate: string;
}

/** Everything one dashboard card shows. Any field can be missing (pre-season, no run yet). */
export interface DashboardMountain {
  id: number;
  slug: string;
  name: string;
  region: string;
  state: string;
  timezone: string;
  hasReport: boolean;
  /** When the resort says it updated the report. Pre-season pages often have none. */
  reportUpdatedAt: string | null;
  /** When we last saw a changed report (the snapshot time). */
  checkedAt: string | null;
  nextReportExpectedAt: string | null;
  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;
  /** Open of total per difficulty, from the latest snapshot's trail rows; null without any. */
  trailBreakdown: TrailBreakdown | null;
  baseDepthMinIn: number | null;
  baseDepthMaxIn: number | null;
  newSnow24hIn: number | null;
  newSnow7dIn: number | null;
  surfacePrimary: string | null;
  /** Current temperature: the Open-Meteo base reading, else the resort's base temp. */
  currentTempF: number | null;
  weatherCode: number | null;
  forecast: ForecastDay[];
  cheapestTicket: CheapestTicket | null;
  /** Today's go-day score; null without any data to score. */
  goDay: GoDayScore | null;
  /**
   * Today's crowd: from live lift waits where the resort publishes them, else
   * estimated from the calendar and conditions. Null with no terrain open.
   */
  crowd: CrowdEstimate | null;
  /**
   * Change in open lifts and trails since the end of yesterday; null when
   * there is no report from before today to compare with.
   */
  sinceYesterday: NetOpenChange | null;
  /** When the data was last checked, and any open scraper problems. */
  freshness: Freshness;
}
