"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/admin/actions";
import { saveWebcam } from "@/app/admin/webcam-actions";
import { inputClass, mutedClass, primaryButtonClass } from "./ui";

export type WebcamValues = {
  id?: number;
  label: string;
  page_url: string;
  image_url: string | null;
};

const FIELDS = [
  { name: "label", label: "Name", placeholder: "Summit", type: "text" },
  {
    name: "page_url",
    label: "Webcam page URL",
    placeholder: "https://…",
    type: "url",
    hint: "The resort's own page. The detail page links here.",
  },
  {
    name: "image_url",
    label: "Still image URL",
    placeholder: "https://…/cam.jpg",
    type: "url",
    optional: true,
    hint: "Only if the resort clearly allows embedding its image. Leave blank for a link only.",
  },
] as const;

/** Adds a webcam to a mountain, or edits one when `webcam` has an id. */
export function WebcamForm({
  mountainId,
  webcam,
}: {
  mountainId: number;
  webcam?: WebcamValues;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    saveWebcam,
    { status: "idle" },
  );
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const editing = webcam?.id != null;
  // React resets a form after its action runs; this puts the values back.
  const values: Record<string, string> =
    state.status === "error" && state.values
      ? state.values
      : editing
        ? {
            label: webcam.label,
            page_url: webcam.page_url,
            image_url: webcam.image_url ?? "",
          }
        : {};

  return (
    <form
      // Keyed on the result so an add clears and an edit shows saved values.
      key={state.status === "idle" ? "idle" : JSON.stringify(state)}
      action={action}
      className="space-y-3"
      noValidate
    >
      <input type="hidden" name="mountain_id" value={mountainId} />
      {editing && <input type="hidden" name="id" value={webcam.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.name} className="block space-y-1">
            <span className="text-sm font-medium">
              {f.label}
              {"optional" in f && (
                <span className={mutedClass}> (optional)</span>
              )}
            </span>
            <input
              name={f.name}
              type={f.type}
              placeholder={f.placeholder}
              defaultValue={values[f.name]}
              aria-invalid={errors[f.name] ? true : undefined}
              className={inputClass}
            />
            {errors[f.name] ? (
              <span className="block text-sm text-red-600 dark:text-red-400">
                {errors[f.name]}
              </span>
            ) : (
              "hint" in f && (
                <span className={`block text-sm ${mutedClass}`}>{f.hint}</span>
              )
            )}
          </label>
        ))}
      </div>
      {state.status !== "idle" && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={
            state.status === "error"
              ? "text-sm text-red-600 dark:text-red-400"
              : "text-sm text-green-700 dark:text-green-400"
          }
        >
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? "Saving…" : editing ? "Save webcam" : "Add webcam"}
      </button>
    </form>
  );
}
