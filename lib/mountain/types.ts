import type { SkiDatabase } from "@ski/core";
import type { LatestConditionsRow } from "@/lib/dashboard/types";

type Ski = SkiDatabase["ski"];

export type { LatestConditionsRow };

export type MountainRow = Pick<
  Ski["Tables"]["mountains"]["Row"],
  | "id"
  | "slug"
  | "name"
  | "region"
  | "state"
  | "timezone"
  | "base_elev_ft"
  | "summit_elev_ft"
  | "conditions_url"
>;

export type DailyRow = Pick<
  Ski["Views"]["daily_conditions"]["Row"],
  | "day"
  | "lifts_open"
  | "lifts_total"
  | "trails_open"
  | "trails_total"
  | "max_lifts_open"
  | "max_trails_open"
  | "base_depth_min_in"
  | "base_depth_max_in"
  | "new_snow_24h_in"
  | "max_new_snow_24h_in"
  | "base_temp_f"
  | "summit_temp_f"
>;

export type DifficultyDailyRow = Pick<
  Ski["Views"]["daily_trail_difficulty"]["Row"],
  "day" | "difficulty" | "max_open" | "total"
>;

export type LiftRow = Pick<
  Ski["Tables"]["lift_status"]["Row"],
  "id" | "name" | "type" | "status" | "hours"
>;

export type TrailRow = Pick<
  Ski["Tables"]["trail_status"]["Row"],
  | "id"
  | "name"
  | "difficulty"
  | "status"
  | "area"
  | "groomed"
  | "snowmaking"
  | "features"
>;

export type DetailWeatherRow = Pick<
  Ski["Tables"]["weather_observations"]["Row"],
  | "observed_at"
  | "elevation"
  | "temp_f"
  | "feels_like_f"
  | "wind_mph"
  | "gust_mph"
  | "weather_code"
>;

export type DetailForecastRow = Pick<
  Ski["Tables"]["forecasts"]["Row"],
  | "fetched_at"
  | "elevation"
  | "forecast_date"
  | "hi_f"
  | "lo_f"
  | "snowfall_in"
  | "precip_prob"
  | "wind_max_mph"
  | "weather_code"
>;

export type Elevation = "base" | "summit";

export interface CurrentWeather {
  observedAt: string;
  tempF: number | null;
  feelsLikeF: number | null;
  windMph: number | null;
  gustMph: number | null;
  weatherCode: number | null;
}

export interface ForecastCell {
  hiF: number | null;
  loF: number | null;
  snowfallIn: number | null;
  precipProb: number | null;
  windMaxMph: number | null;
  weatherCode: number | null;
}

export interface DetailForecastDay {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  base: ForecastCell | null;
  summit: ForecastCell | null;
}

/** A link to one of the resort's webcams (ski.mountain_webcams). */
export interface WebcamRow {
  id: number;
  label: string;
  page_url: string;
  /** A still image the resort allows embedding; null means link only. */
  image_url: string | null;
}

export type AccuracyRow = Pick<
  Ski["Views"]["forecast_accuracy"]["Row"],
  | "day"
  | "elevation"
  | "lead_days"
  | "forecast_snowfall_in"
  | "forecast_hi_f"
  | "model_snowfall_in"
  | "model_hi_f"
  | "reported_snow_in"
>;
