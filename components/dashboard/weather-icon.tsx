import { describeWeatherCode, type WeatherIcon as Icon } from "@ski/core";

const GLYPHS: Record<Icon, string> = {
  clear: "☀️",
  "partly-cloudy": "⛅",
  cloudy: "☁️",
  fog: "🌫️",
  drizzle: "🌦️",
  "freezing-drizzle": "🌧️",
  rain: "🌧️",
  "freezing-rain": "🌧️",
  snow: "❄️",
  "snow-grains": "🌨️",
  "rain-showers": "🌦️",
  "snow-showers": "🌨️",
  thunderstorm: "⛈️",
  "thunderstorm-hail": "⛈️",
  unknown: "",
};

/** A weather glyph for a WMO code, labelled for screen readers. Renders nothing for unknown codes. */
export function WeatherIcon({
  code,
  className,
}: {
  code: number | null;
  className?: string;
}) {
  const { icon, label } = describeWeatherCode(code);
  if (icon === "unknown") return null;
  return (
    <span role="img" aria-label={label} title={label} className={className}>
      {GLYPHS[icon]}
    </span>
  );
}
