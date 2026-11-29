/**
 * WMO weather interpretation codes, as returned by Open-Meteo in `weather_code`.
 * See the "WMO Weather interpretation codes" table at https://open-meteo.com/en/docs.
 *
 * `icon` is a stable, library-agnostic name. The UI maps it to whatever icon set it uses.
 */

export type WeatherIcon =
  | "clear"
  | "partly-cloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "freezing-drizzle"
  | "rain"
  | "freezing-rain"
  | "snow"
  | "snow-grains"
  | "rain-showers"
  | "snow-showers"
  | "thunderstorm"
  | "thunderstorm-hail"
  | "unknown";

export interface WeatherDescription {
  code: number;
  label: string;
  icon: WeatherIcon;
}

const WMO: Readonly<Record<number, Omit<WeatherDescription, "code">>> = {
  0: { label: "Clear sky", icon: "clear" },
  1: { label: "Mainly clear", icon: "partly-cloudy" },
  2: { label: "Partly cloudy", icon: "partly-cloudy" },
  3: { label: "Overcast", icon: "cloudy" },
  45: { label: "Fog", icon: "fog" },
  48: { label: "Depositing rime fog", icon: "fog" },
  51: { label: "Light drizzle", icon: "drizzle" },
  53: { label: "Moderate drizzle", icon: "drizzle" },
  55: { label: "Dense drizzle", icon: "drizzle" },
  56: { label: "Light freezing drizzle", icon: "freezing-drizzle" },
  57: { label: "Dense freezing drizzle", icon: "freezing-drizzle" },
  61: { label: "Slight rain", icon: "rain" },
  63: { label: "Moderate rain", icon: "rain" },
  65: { label: "Heavy rain", icon: "rain" },
  66: { label: "Light freezing rain", icon: "freezing-rain" },
  67: { label: "Heavy freezing rain", icon: "freezing-rain" },
  71: { label: "Slight snow", icon: "snow" },
  73: { label: "Moderate snow", icon: "snow" },
  75: { label: "Heavy snow", icon: "snow" },
  77: { label: "Snow grains", icon: "snow-grains" },
  80: { label: "Slight rain showers", icon: "rain-showers" },
  81: { label: "Moderate rain showers", icon: "rain-showers" },
  82: { label: "Violent rain showers", icon: "rain-showers" },
  85: { label: "Slight snow showers", icon: "snow-showers" },
  86: { label: "Heavy snow showers", icon: "snow-showers" },
  95: { label: "Thunderstorm", icon: "thunderstorm" },
  96: { label: "Thunderstorm with slight hail", icon: "thunderstorm-hail" },
  99: { label: "Thunderstorm with heavy hail", icon: "thunderstorm-hail" },
};

/** Label and icon for a WMO code. Unknown or missing codes map to `unknown`. */
export function describeWeatherCode(
  code: number | null | undefined,
): WeatherDescription {
  if (code == null) return { code: -1, label: "Unknown", icon: "unknown" };
  const hit = WMO[code];
  return hit ? { code, ...hit } : { code, label: "Unknown", icon: "unknown" };
}

/** All known codes, for exhaustive tests and UI legends. */
export const WMO_CODES: readonly number[] = Object.keys(WMO).map(Number);
