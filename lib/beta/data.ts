import "server-only";
import { cache } from "react";
import { loadDashboard } from "@/lib/dashboard/data";

/**
 * The dashboard rows, read once per request: the split view's layout lists
 * them and its index page picks the mountain to open from them.
 */
export const loadRail = cache(loadDashboard);
