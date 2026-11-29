import type { SkiDatabase } from "@ski/core";

export type ActiveAlertRow = Pick<
  SkiDatabase["ski"]["Views"]["active_weather_alerts"]["Row"],
  "id" | "mountain_id" | "event" | "severity" | "headline" | "onset" | "ends"
>;

/** One NWS winter alert in effect at a mountain. */
export interface WeatherAlert {
  id: number;
  event: string;
  severity: string;
  headline: string | null;
  /** UTC ISO; when the hazard starts. */
  onset: string | null;
  /** UTC ISO; when it ends. */
  ends: string | null;
}

/** Active alerts per mountain id, worst first. Mountains without alerts are absent. */
export type AlertsByMountain = ReadonlyMap<number, readonly WeatherAlert[]>;
