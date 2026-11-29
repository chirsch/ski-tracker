"use client";

import { useActionState } from "react";
import { addMountain, type ActionState } from "@/app/admin/actions";
import { inputClass, mutedClass, primaryButtonClass } from "./ui";

type Field = {
  name: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  type?: "text" | "url";
  inputMode?: "decimal" | "numeric";
  hint?: string;
};

const FIELDS: Field[] = [
  { name: "name", label: "Name", placeholder: "Jay Peak", required: true },
  {
    name: "slug",
    label: "Slug",
    placeholder: "jay-peak",
    hint: "Leave blank to make one from the name.",
  },
  { name: "region", label: "Region", placeholder: "Northeast" },
  { name: "state", label: "State", placeholder: "VT", required: true },
  {
    name: "lat",
    label: "Latitude",
    placeholder: "44.9379",
    required: true,
    inputMode: "decimal",
  },
  {
    name: "lon",
    label: "Longitude",
    placeholder: "-72.5045",
    required: true,
    inputMode: "decimal",
  },
  {
    name: "base_elev_ft",
    label: "Base elevation (ft)",
    placeholder: "1815",
    required: true,
    inputMode: "numeric",
  },
  {
    name: "summit_elev_ft",
    label: "Summit elevation (ft)",
    placeholder: "3968",
    required: true,
    inputMode: "numeric",
    hint: "Top of the highest lift.",
  },
  { name: "timezone", label: "Time zone", placeholder: "America/New_York" },
  {
    name: "conditions_url",
    label: "Conditions page URL",
    type: "url",
    required: true,
  },
  { name: "tickets_url", label: "Tickets URL", type: "url" },
];

export function MountainForm({ adapters }: { adapters: string[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    addMountain,
    { status: "idle" },
  );
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  // React resets a form after its action runs; this puts the values back.
  const values = state.status === "error" ? (state.values ?? {}) : {};

  return (
    // Keyed on success so the fields clear after a mountain is added.
    <form
      key={state.status === "idle" ? "idle" : JSON.stringify(state)}
      action={action}
      className="space-y-4"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.name} className="block space-y-1">
            <span className="text-sm font-medium">
              {f.label}
              {!f.required && <span className={mutedClass}> (optional)</span>}
            </span>
            <input
              name={f.name}
              type={f.type ?? "text"}
              inputMode={f.inputMode}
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
              f.hint && (
                <span className={`block text-sm ${mutedClass}`}>{f.hint}</span>
              )
            )}
          </label>
        ))}
        <label className="block space-y-1">
          <span className="text-sm font-medium">Site adapter</span>
          <select
            name="adapter"
            defaultValue={values.adapter ?? adapters[0]}
            className={inputClass}
          >
            {adapters.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <span className={`block text-sm ${mutedClass}`}>
            The parser for the conditions page. ORDA covers Belleayre, Whiteface
            and Gore.
          </span>
        </label>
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
        {pending ? "Adding…" : "Add mountain"}
      </button>
    </form>
  );
}
