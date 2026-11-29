"use client";

import { useEffect } from "react";
import { clearOfflineData } from "@/lib/pwa/offline-data";

/**
 * Rendered on the sign-in pages. Whoever reaches them is signed out, so any
 * saved dashboard or mountain pages on this device go.
 */
export function ClearOfflineData() {
  useEffect(() => {
    void clearOfflineData();
  }, []);
  return null;
}
