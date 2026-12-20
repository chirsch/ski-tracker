"use client";

import { useActionState, useState } from "react";
import {
  saveDigestSettings,
  sendTestDigest,
  type AlertsState,
} from "@/app/alerts/actions";
import {
  buttonClass,
  mutedClass,
  primaryButtonClass,
} from "@/components/admin/ui";
import {
  HOUR_CHOICES,
  WEEKDAYS,
  hourLabel,
  type DigestSettings,
} from "@/lib/digest/settings";

const idle: AlertsState = { status: "idle" };

function Status({ state }: { state: AlertsState }) {
  if (state.status === "error")
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    );
  if (state.status === "done")
    return (
      <p role="status" className="text-sm text-green-700 dark:text-green-400">
        {state.message}
      </p>
    );
  return null;
}

const selectClass =
  "rounded-md border border-black/20 bg-transparent px-2 py-1 dark:border-white/20";

export type DigestMountainChoice = { id: number; name: string };

/**
 * The morning digest: on/off, days, time, which mountains, and whether to
 * skip quiet days. React resets a form after its action runs, so the parent
 * keys this on the saved settings to remount it with them.
 */
export function DigestForm({
  settings,
  mountains,
  followedIds,
  email,
}: {
  settings: DigestSettings;
  mountains: DigestMountainChoice[];
  followedIds: number[];
  email: string | null;
}) {
  const [state, action, pending] = useActionState(saveDigestSettings, idle);
  const [which, setWhich] = useState<"following" | "pick">(
    settings.mountainIds ? "pick" : "following",
  );
  const picked = new Set(settings.mountainIds ?? followedIds);
  const days = new Set(settings.days);

  return (
    <form action={action} className="space-y-4">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={settings.enabled}
        />
        <span className="font-medium">
          Email me a morning digest
          {email ? (
            <span className={`font-normal ${mutedClass}`}> at {email}</span>
          ) : null}
        </span>
      </label>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">On these days</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => (
            <label
              key={d.value}
              className="flex items-center gap-1 rounded-md border border-black/15 px-2 py-1 text-sm dark:border-white/15"
            >
              <input
                type="checkbox"
                name="day"
                value={d.value}
                defaultChecked={days.has(d.value)}
                aria-label={d.long}
              />
              <span aria-hidden="true">{d.short}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">At</span>
        <select
          name="send_hour"
          defaultValue={String(settings.sendHour)}
          className={selectClass}
          aria-label="Send time"
        >
          {HOUR_CHOICES.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
        <span className={`text-sm ${mutedClass}`}>Eastern</span>
      </label>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Mountains</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="which"
            value="following"
            checked={which === "following"}
            onChange={() => setWhich("following")}
          />
          <span>
            The ones I follow{" "}
            <span className={mutedClass}>({followedIds.length})</span>
          </span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="which"
            value="pick"
            checked={which === "pick"}
            onChange={() => setWhich("pick")}
          />
          <span>Only these</span>
        </label>
        {which === "pick" && (
          <div className="grid grid-cols-2 gap-1 pl-6 text-sm sm:grid-cols-3">
            {mountains.map((m) => (
              <label key={m.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="mountain"
                  value={m.id}
                  defaultChecked={picked.has(m.id)}
                />
                <span>{m.name}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="skip_quiet"
          defaultChecked={settings.skipQuiet}
        />
        <span>Skip it when nothing is open and no snow is on the way</span>
      </label>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : "Save"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

/** Sends today's digest now, whatever the day, so you can see what it looks like. */
export function DigestTestButton() {
  const [state, action, pending] = useActionState(sendTestDigest, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Sending…" : "Send me today's now"}
      </button>
      <Status state={state} />
    </form>
  );
}
