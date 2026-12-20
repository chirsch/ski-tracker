// Supabase-backed Store for the ingest function. Uses the service role, which
// bypasses RLS; it only ever runs inside the Edge Function.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SkiDatabase } from "@ski/core";
import {
  RAW_BUCKET,
  TRACKED_FIELDS,
  type LastOk,
  type Mountain,
  type Store,
  type TrackedSummary,
} from "./ingest.ts";

type Client = SupabaseClient<SkiDatabase, "ski">;

const MOUNTAIN_COLUMNS =
  "id, slug, lat, lon, base_elev_ft, summit_elev_ft, timezone, conditions_url, conditions_extra_urls, adapter";

// TrackedSummary key → condition_snapshots column.
const SUMMARY_COLUMNS: Record<keyof TrackedSummary, string> = {
  liftsOpen: "lifts_open",
  trailsOpen: "trails_open",
  baseDepthMinIn: "base_depth_min_in",
  baseDepthMaxIn: "base_depth_max_in",
  newSnow24hIn: "new_snow_24h_in",
  seasonTotalIn: "season_total_in",
  surfacePrimary: "surface_primary",
  reportUpdatedAt: "report_updated_at",
};

export function supabaseStore(db: Client): Store {
  const check = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  const must = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
    const d = check(r);
    if (d === null || d === undefined) throw new Error("no row returned");
    return d as NonNullable<T>;
  };

  return {
    async activeMountains() {
      const rows = check(
        await db
          .from("mountains")
          .select(MOUNTAIN_COLUMNS)
          .eq("active", true)
          .order("id"),
      );
      return rows as Mountain[];
    },

    async mountainBySlug(slug) {
      const rows = check(
        await db
          .from("mountains")
          .select(MOUNTAIN_COLUMNS)
          .eq("slug", slug)
          .limit(1),
      );
      return ((rows as unknown as Mountain[])[0]) ?? null;
    },

    async lastOk(mountainId) {
      const rows = check(
        await db
          .from("scrape_runs")
          .select(
            `content_hash, condition_snapshots(${Object.values(SUMMARY_COLUMNS).join(", ")})`,
          )
          .eq("mountain_id", mountainId)
          .eq("status", "ok")
          .order("started_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(1),
      ) as unknown as {
        content_hash: string | null;
        condition_snapshots: Record<string, unknown> | Record<string, unknown>[] | null;
      }[];
      const row = rows[0];
      if (!row) return null;
      const snap = Array.isArray(row.condition_snapshots)
        ? row.condition_snapshots[0]
        : row.condition_snapshots;
      let summary: TrackedSummary | null = null;
      if (snap) {
        summary = {} as TrackedSummary;
        for (const k of Object.keys(TRACKED_FIELDS) as (keyof TrackedSummary)[])
          (summary as Record<string, unknown>)[k] = snap[SUMMARY_COLUMNS[k]] ?? null;
      }
      return { contentHash: row.content_hash, summary } satisfies LastOk;
    },

    async startRun(mountainId, startedAt) {
      const row = must(
        await db
          .from("scrape_runs")
          .insert({ mountain_id: mountainId, started_at: startedAt })
          .select("id")
          .single(),
      );
      return row.id;
    },

    async finishRun(runId, patch) {
      check(await db.from("scrape_runs").update(patch).eq("id", runId));
    },

    async insertSnapshot(mountainId, runId, observedAt, report) {
      return must(
        await db.rpc("ingest_conditions", {
          p_mountain_id: mountainId,
          p_run_id: runId,
          p_observed_at: observedAt,
          p_report: JSON.parse(JSON.stringify(report)),
        }),
      );
    },

    async insertLiftWaits(mountainId, rows) {
      if (rows.length)
        check(
          await db
            .from("lift_waits")
            .insert(rows.map((r) => ({ ...r, mountain_id: mountainId }))),
        );
    },

    async insertWeather(mountainId, observations, forecasts) {
      if (observations.length)
        check(
          await db.from("weather_observations").upsert(
            observations.map((o) => ({ ...o, mountain_id: mountainId })),
            { onConflict: "mountain_id,elevation,observed_at", ignoreDuplicates: true },
          ),
        );
      if (forecasts.length)
        check(
          await db.from("forecasts").upsert(
            forecasts.map((f) => ({ ...f, mountain_id: mountainId })),
            {
              onConflict: "mountain_id,elevation,fetched_at,forecast_date",
              ignoreDuplicates: true,
            },
          ),
        );
    },

    async syncAlerts(mountainId, fetchedAt, alerts) {
      const n = check(
        await db.rpc("sync_weather_alerts", {
          p_mountain_id: mountainId,
          p_fetched_at: fetchedAt,
          p_alerts: JSON.parse(JSON.stringify(alerts)),
        }),
      );
      return Number(n ?? 0);
    },

    async archive(path, html) {
      check(
        await db.storage.from(RAW_BUCKET).upload(path, new Blob([html], { type: "text/html" }), {
          contentType: "text/html",
          upsert: true,
        }),
      );
    },

    async listRaw() {
      const bucket = db.storage.from(RAW_BUCKET);
      const out: { path: string; createdAt: string }[] = [];
      // Objects live one level down, at <slug>/<time>.html.
      const folders = check(await bucket.list("", { limit: 1000 })) ?? [];
      for (const f of folders) {
        if (f.id) continue; // a file at the root, not a folder
        for (let offset = 0; ; offset += 1000) {
          const page =
            check(
              await bucket.list(f.name, {
                limit: 1000,
                offset,
                sortBy: { column: "name", order: "asc" },
              }),
            ) ?? [];
          for (const o of page)
            if (o.id && o.created_at)
              out.push({ path: `${f.name}/${o.name}`, createdAt: o.created_at });
          if (page.length < 1000) break;
        }
      }
      return out;
    },

    async removeRaw(paths) {
      if (paths.length) check(await db.storage.from(RAW_BUCKET).remove(paths));
    },
  };
}
