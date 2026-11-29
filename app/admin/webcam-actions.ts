"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/admin/access";
import { moveWebcam, parseWebcamForm } from "@/lib/admin/webcams";
import type { ActionState } from "./actions";

const NOT_ADMIN = {
  status: "error",
  message: "Only Ski Tracker admins can do that.",
} as const satisfies ActionState;

function id(formData: FormData, name: string): number | null {
  const v = formData.get(name);
  const n = typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

function revalidate() {
  revalidatePath("/admin");
  revalidatePath("/m/[slug]", "page");
}

/** Adds a webcam (no `id`) or edits one (with `id`). */
export async function saveWebcam(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getAdminContext();
  if (!ctx) return NOT_ADMIN;
  const mountainId = id(formData, "mountain_id");
  const webcamId = id(formData, "id");
  if (!mountainId) return { status: "error", message: "Unknown mountain." };

  const values = {
    label: String(formData.get("label") ?? ""),
    page_url: String(formData.get("page_url") ?? ""),
    image_url: String(formData.get("image_url") ?? ""),
  };
  const parsed = parseWebcamForm(formData);
  if (!parsed.ok)
    return {
      status: "error",
      message: "Fix the highlighted fields.",
      fieldErrors: parsed.errors,
      values,
    };

  const table = ctx.supabase.schema("ski").from("mountain_webcams");
  let error;
  if (webcamId) {
    ({ error } = await table
      .update(parsed.value)
      .eq("id", webcamId)
      .eq("mountain_id", mountainId));
  } else {
    // New webcams go to the end of the list.
    const { data: last } = await table
      .select("sort")
      .eq("mountain_id", mountainId)
      .order("sort", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sort = ((last as { sort: number } | null)?.sort ?? -1) + 1;
    ({ error } = await table.insert({
      ...parsed.value,
      mountain_id: mountainId,
      sort,
    }));
  }
  if (error) {
    console.error("save webcam failed:", error.code, error.message);
    if (error.code === "42501") return NOT_ADMIN;
    return { status: "error", message: "Couldn't save the webcam.", values };
  }
  revalidate();
  return {
    status: "done",
    message: webcamId
      ? `Saved ${parsed.value.label}.`
      : `Added ${parsed.value.label}.`,
  };
}

export async function deleteWebcam(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const webcamId = id(formData, "id");
  if (!webcamId) return;
  const { error } = await ctx.supabase
    .schema("ski")
    .from("mountain_webcams")
    .delete()
    .eq("id", webcamId);
  if (error) console.error("delete webcam failed:", error.message);
  revalidate();
}

export async function reorderWebcam(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const mountainId = id(formData, "mountain_id");
  const webcamId = id(formData, "id");
  const dir = formData.get("dir");
  if (!mountainId || !webcamId || (dir !== "up" && dir !== "down")) return;

  const table = ctx.supabase.schema("ski").from("mountain_webcams");
  const { data, error } = await table
    .select("id, sort")
    .eq("mountain_id", mountainId);
  if (error) {
    console.error("reorder webcams failed:", error.message);
    return;
  }
  const changes = moveWebcam(
    (data ?? []) as { id: number; sort: number }[],
    webcamId,
    dir,
  );
  // At most a handful of rows per mountain, so one update each is fine.
  for (const c of changes) {
    const { error: e } = await table.update({ sort: c.sort }).eq("id", c.id);
    if (e) console.error("reorder webcams failed:", e.message);
  }
  revalidate();
}
