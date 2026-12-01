"use client";

import { useActionState } from "react";
import { saveSkiDay, type SkiDayState } from "@/app/ski-days/actions";
import { inputClass, primaryButtonClass } from "@/components/admin/ui";
import { NOTE_MAX } from "@/lib/ski-days/season";

const initial: SkiDayState = { status: "idle" };

export const RATING_LABELS = ["", "Rough", "Meh", "Good", "Great", "Epic"];

/**
 * Logs a new day (no `editing`) or edits an existing one. A plain form, so it
 * works before JavaScript loads.
 */
export function SkiDayForm({
  mountainId,
  today,
  editing,
}: {
  mountainId: number;
  /** Latest date to offer, `YYYY-MM-DD` in the mountain's time zone. */
  today: string;
  editing?: {
    id: number;
    day: string;
    rating: number | null;
    note: string | null;
  };
}) {
  const [state, action, pending] = useActionState(saveSkiDay, initial);
  const prefix = editing
    ? `ski-day-${editing.id}`
    : `ski-day-new-${mountainId}`;
  return (
    <form action={action} className="space-y-3">
      {editing && <input type="hidden" name="id" value={editing.id} />}
      <input type="hidden" name="mountain_id" value={mountainId} />
      <div className="grid gap-3">
        <label
          className="block min-w-0 space-y-1 text-sm"
          htmlFor={`${prefix}-day`}
        >
          <span className="block">Date</span>
          <input
            id={`${prefix}-day`}
            type="date"
            name="day"
            required
            max={today}
            min="2000-01-01"
            defaultValue={editing?.day ?? today}
            // iOS Safari gives date inputs a wide intrinsic size and centred
            // text; let it shrink to the column and align like the others.
            className={`${inputClass} block min-w-0 appearance-none text-left [&::-webkit-date-and-time-value]:text-left`}
          />
        </label>
        <label
          className="block min-w-0 space-y-1 text-sm"
          htmlFor={`${prefix}-rating`}
        >
          <span className="block">Rating</span>
          <select
            id={`${prefix}-rating`}
            name="rating"
            defaultValue={editing?.rating?.toString() ?? ""}
            className={`${inputClass} block min-w-0`}
          >
            <option value="">No rating</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {"★".repeat(n)} {RATING_LABELS[n]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1 text-sm" htmlFor={`${prefix}-note`}>
        <span className="block">Note</span>
        <textarea
          id={`${prefix}-note`}
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          defaultValue={editing?.note ?? ""}
          placeholder="Optional"
          className={inputClass}
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : editing ? "Save changes" : "Log day"}
        </button>
        {state.status === "saved" && (
          <p
            role="status"
            className="text-sm text-green-700 dark:text-green-300"
          >
            Saved.
          </p>
        )}
        {state.status === "error" && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
