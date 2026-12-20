import type { Metadata } from "next";
import { GoDayExplainer } from "@/components/go-day-explainer";

export const metadata: Metadata = {
  title: "How the go-day score works · Ski Tracker",
};

export default function GoScorePage() {
  return <GoDayExplainer />;
}
