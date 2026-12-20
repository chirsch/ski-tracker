// Shared parsing and normalization code for the Next.js app and the Deno Edge Function.
// Keep this package free of Node-only APIs. Relative imports use explicit `.ts`
// extensions so Deno can resolve them.
export const CORE_PACKAGE = "@ski/core";

export * from "./types.ts";
export {
  adapters,
  getAdapter,
  isAdapterName,
  type AdapterName,
} from "./adapters/index.ts";
export { parseOrdaConditions } from "./adapters/orda.ts";
export { parseVailConditions } from "./adapters/vail.ts";
export { parsePowdrConditions } from "./adapters/powdr.ts";
export { parseAlterraConditions } from "./adapters/alterra.ts";
export { parseBoyneConditions } from "./adapters/boyne.ts";
export { parsePropsnowConditions } from "./adapters/propsnow.ts";
export { parseBoltonConditions } from "./adapters/bolton.ts";
export { parseBurkeConditions } from "./adapters/burke.ts";
export { parseCannonConditions } from "./adapters/cannon.ts";
export { parseSmuggsConditions } from "./adapters/smuggs.ts";
export { parseMagicConditions } from "./adapters/magic.ts";
export { parseLumiplanConditions } from "./adapters/lumiplan.ts";
export { joinPages, pageUrls, PAGE_SEPARATOR } from "./pages.ts";
export { contentHash, VOLATILE_FIELDS } from "./contentHash.ts";
export type { Database as SkiDatabase } from "./db.types.ts";
export {
  describeWeatherCode,
  type WeatherDescription,
  type WeatherIcon,
} from "./weather/wmo.ts";
export {
  getCurrentAndForecast,
  type CurrentAndForecast,
  type ForecastRow,
  type OpenMeteoError,
  type WeatherObservationRow,
} from "./weather/openMeteo.ts";
export {
  alertsUrl,
  compareAlerts,
  getActiveAlerts,
  isWinterEvent,
  NWS_ALERTS_URL,
  parseNwsAlerts,
  severityRank,
  WINTER_EVENTS,
  type AlertSeverity,
  type NwsError,
  type WeatherAlertRow,
} from "./weather/nws.ts";
export {
  DIFFICULTY_KEYS,
  DIFFICULTY_LABELS,
  dedupeTrails,
  difficultyKey,
  isNordicTrail,
  moreOpenStatus,
  trailBreakdown,
  trailKey,
  type DifficultyCount,
  type DifficultyKey,
  type TrailBreakdown,
  type TrailLike,
} from "./trails.ts";
export {
  GO_DAY_BANDS,
  GO_DAY_DEFAULTS,
  GO_DAY_TUNING,
  GO_DAY_WEIGHTS,
  goDayLabel,
  goDayScore,
  goDayWeek,
  surfaceQuality,
  type GoDayConfig,
  type GoDayCurrent,
  type GoDayDay,
  type GoDayFactor,
  type GoDayFactorKey,
  type GoDayForecastDay,
  type GoDayInput,
  type GoDayLabel,
  type GoDayPenalty,
  type GoDayReason,
  type GoDayScore,
  type GoDayTuning,
  type GoDayWeights,
} from "./goDay.ts";
export {
  CROWD_BANDS,
  CROWD_WAIT_BANDS,
  averageWait,
  crowdEstimate,
  crowdLabel,
  crowdLabelForWait,
  crowdPeriod,
  crowdWeek,
  type CrowdDay,
  type CrowdEstimate,
  type CrowdInput,
  type CrowdLabel,
} from "./crowd.ts";
export {
  rankPlanner,
  type PlannerMountain,
  type PlannerRank,
  type PlannerResult,
  type PlannerScore,
} from "./planner.ts";
export { startOfLocalDay } from "./time.ts";
export {
  diffSnapshots,
  diffTerrain,
  formatNetOpenChange,
  isEmptyDiff,
  netOpenChange,
  statusChangeKind,
  type NetOpenChange,
  type OpenCounts,
  type Rename,
  type SnapshotDiff,
  type SnapshotTerrain,
  type StatusChangeKind,
  type TerrainChange,
  type TerrainDiff,
  type TerrainRowLike,
} from "./changes.ts";
