import type { Metadata } from "next";
import { Landing, MOUNTAIN_COUNT } from "@/components/landing/landing";

export const metadata: Metadata = {
  title: "Ski Tracker · Northeast ski conditions, updated hourly",
  description: `Lifts, trails, base depth, weather and a go-day score for ${MOUNTAIN_COUNT} Northeast ski mountains, side by side and updated every hour.`,
};

export default function WelcomePage() {
  return <Landing />;
}
