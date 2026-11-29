// Adapter registry: `ski.mountains.adapter` names the site platform, and
// ingestion looks up the parser with `getAdapter(mountain.adapter)`.
// To support a new platform, add a parser here.
import type { ConditionsAdapter } from "../types.ts";
import { parseOrdaConditions } from "./orda.ts";
import { parseVailConditions } from "./vail.ts";

export const adapters = {
  orda: parseOrdaConditions,
  vail: parseVailConditions,
} satisfies Record<string, ConditionsAdapter>;

export type AdapterName = keyof typeof adapters;

export function isAdapterName(name: string): name is AdapterName {
  return Object.prototype.hasOwnProperty.call(adapters, name);
}

export function getAdapter(name: string): ConditionsAdapter {
  if (!isAdapterName(name))
    throw new Error(`Unknown conditions adapter: ${name}`);
  return adapters[name];
}

export { parseOrdaConditions, parseVailConditions };
