"use client";

import { useActionState } from "react";
import {
  connectTelegram,
  disconnectTelegram,
  saveAlertSettings,
  sendTestAlert,
  setEmailAlerts,
  setHealthAlerts,
  type AlertsState,
} from "@/app/alerts/actions";
import {
  buttonClass,
  mutedClass,
  primaryButtonClass,
} from "@/components/admin/ui";
import {
  POWDER_CHOICES,
  STORM_CHOICES,
  type AlertSettings,
} from "@/lib/alerts/settings";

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

/**
 * Storm and powder thresholds plus quiet hours.
 *
 * React resets the form after each save, and a <select> resets to the
 * defaultValue it mounted with (React doesn't update it afterwards). Keying
 * each select on its saved value remounts it, so the reset shows the saved
 * amount instead of the old one.
 */
export function AlertRulesForm({ settings }: { settings: AlertSettings }) {
  const [state, action, pending] = useActionState(saveAlertSettings, idle);
  return (
    <form action={action} className="space-y-4">
      <fieldset className="space-y-1">
        <label className="flex flex-wrap items-center gap-2">
          <input
            type="checkbox"
            name="storm_enabled"
            defaultChecked={settings.stormEnabled}
          />
          <span>
            Storm coming: a storm starting within 3 days is forecast to bring
          </span>
          <select
            key={settings.stormMinIn}
            name="storm_min_in"
            defaultValue={String(settings.stormMinIn)}
            className={selectClass}
            aria-label="Storm alert threshold in inches"
          >
            {STORM_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n}&quot;
              </option>
            ))}
          </select>
          <span>or more</span>
        </label>
        <p className={`pl-6 text-sm ${mutedClass}`}>
          Summit forecast from Open-Meteo. You hear again only if the storm
          grows by 4&quot;.
        </p>
      </fieldset>
      <fieldset className="space-y-1">
        <label className="flex flex-wrap items-center gap-2">
          <input
            type="checkbox"
            name="powder_enabled"
            defaultChecked={settings.powderEnabled}
          />
          <span>Fresh snow: the resort reports</span>
          <select
            key={settings.powderMinIn}
            name="powder_min_in"
            defaultValue={String(settings.powderMinIn)}
            className={selectClass}
            aria-label="Fresh snow alert threshold in inches"
          >
            {POWDER_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n}&quot;
              </option>
            ))}
          </select>
          <span>or more in the past 24 hours</span>
        </label>
        <p className={`pl-6 text-sm ${mutedClass}`}>Once a day per mountain.</p>
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="quiet_hours"
          defaultChecked={settings.quietHours}
        />
        <span>Quiet hours: hold alerts from 10 PM until 7 AM Eastern</span>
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

export function EmailToggle({
  email,
  on,
}: {
  email: string | null;
  on: boolean;
}) {
  const [state, action, pending] = useActionState(setEmailAlerts, idle);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">Email</p>
          <p className={`text-sm ${mutedClass}`}>
            {on ? `On, to ${email ?? "your sign-in address"}` : "Off"}
          </p>
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : on ? "Turn off" : "Turn on"}
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}

/** Admins only: the scraper health alerts switch. */
export function HealthToggle({ on }: { on: boolean }) {
  const [state, action, pending] = useActionState(setHealthAlerts, idle);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">Data problems</p>
          <p className={`text-sm ${mutedClass}`}>
            {on
              ? "On. A message when conditions stop updating, checks keep failing, or the report loses its lift or trail counts, and another when it's fixed. Email goes to your sign-in address even with snow-alert email off; Telegram too if it's connected."
              : "Off"}
          </p>
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : on ? "Turn off" : "Turn on"}
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}

export function TelegramControls({
  connected,
  available,
}: {
  connected: boolean;
  available: boolean;
}) {
  const [connectState, connect, connecting] = useActionState(
    connectTelegram,
    idle,
  );
  const [offState, off, turningOff] = useActionState(disconnectTelegram, idle);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">Telegram</p>
          <p className={`text-sm ${mutedClass}`}>
            {connected
              ? "On. Alerts arrive as messages from the bot."
              : available
                ? "Off. Connect opens Telegram; press Start there, then come back and reload."
                : "Not available yet."}
          </p>
        </div>
        {connected ? (
          <form action={off}>
            <button type="submit" disabled={turningOff} className={buttonClass}>
              {turningOff ? "Saving…" : "Turn off"}
            </button>
          </form>
        ) : (
          available && (
            <form action={connect}>
              <button
                type="submit"
                disabled={connecting}
                className={buttonClass}
              >
                {connecting ? "Opening…" : "Connect Telegram"}
              </button>
            </form>
          )
        )}
      </div>
      <Status state={connectState} />
      <Status state={offState} />
    </div>
  );
}

export function TestButton({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState(sendTestAlert, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={pending || disabled}
        className={buttonClass}
      >
        {pending ? "Sending…" : "Send a test"}
      </button>
      <Status state={state} />
    </form>
  );
}
