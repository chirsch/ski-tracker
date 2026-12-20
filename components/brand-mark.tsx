import { useId } from "react";

/** The ridge: one line over three peaks, the tallest in the middle. */
export const RIDGE_PATH = "M8 47 L20 31 L26 37 L34 18 L42 32 L47 27 L56 47";

/**
 * The app's logo without its tile: the glowing ridge line, sky to emerald
 * like the score rings and the Request access button. Same artwork as
 * app/icon.svg and the PWA icons in public/icons/.
 */
export function BrandMark({ className = "h-6 w-6" }: { className?: string }) {
  const id = useId();
  const line = `${id}-line`;
  const glow = `${id}-glow`;
  return (
    <svg
      viewBox="4 12 56 40"
      className={`overflow-visible ${className}`}
      aria-hidden="true"
      data-brand-mark
    >
      <defs>
        <linearGradient
          id={line}
          x1="8"
          y1="0"
          x2="56"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset=".5" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#34d399" />
        </linearGradient>
        <filter id={glow} x="-30%" y="-40%" width="160%" height="180%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      <path
        d={RIDGE_PATH}
        fill="none"
        stroke={`url(#${line})`}
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${glow})`}
        opacity={0.7}
      />
      <path
        d={RIDGE_PATH}
        fill="none"
        stroke={`url(#${line})`}
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
