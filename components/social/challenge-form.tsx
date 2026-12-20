"use client";

import { useActionState, useState } from "react";
import { createChallenge, type ChallengeState } from "@/app/challenges/actions";
import {
  inputClass,
  mutedClass,
  primaryButtonClass,
} from "@/components/admin/ui";
import { METRICS, TITLE_MAX, type Metric } from "@/lib/social/challenges";
import type { Person } from "@/lib/social/friends";

const initial: ChallengeState = { status: "idle" };

/** Starts a challenge: what to count, the dates, and which friends to invite. */
export function ChallengeForm({
  friends,
  mountains,
  startsOn,
  endsOn,
}: {
  friends: Person[];
  mountains: { id: number; name: string }[];
  startsOn: string;
  endsOn: string;
}) {
  const [state, action, pending] = useActionState(createChallenge, initial);
  const [metric, setMetric] = useState<Metric>("days");
  return (
    <form action={action} className="max-w-lg space-y-3">
      <div className="space-y-1">
        <label htmlFor="challenge-title" className="text-sm">
          Name
        </label>
        <input
          id="challenge-title"
          name="title"
          required
          maxLength={TITLE_MAX}
          placeholder="Most days before New Year"
          className={inputClass}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="challenge-metric" className="text-sm">
          Who wins
        </label>
        <select
          id="challenge-metric"
          name="metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value as Metric)}
          className={inputClass}
        >
          {METRICS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      {metric === "days_at" && (
        <div className="space-y-1">
          <label htmlFor="challenge-mountain" className="text-sm">
            Mountain
          </label>
          <select
            id="challenge-mountain"
            name="mountain_id"
            required
            className={inputClass}
          >
            {mountains.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="challenge-start" className="text-sm">
            Starts
          </label>
          <input
            id="challenge-start"
            type="date"
            name="starts_on"
            required
            defaultValue={startsOn}
            className={inputClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="challenge-end" className="text-sm">
            Ends
          </label>
          <input
            id="challenge-end"
            type="date"
            name="ends_on"
            required
            defaultValue={endsOn}
            className={inputClass}
          />
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm">Invite friends</legend>
        {friends.length === 0 ? (
          <p className={`text-sm ${mutedClass}`}>
            Add friends first, or start it now and invite them later.
          </p>
        ) : (
          friends.map((f) => (
            <label key={f.userId} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="invite" value={f.userId} />
              {f.name}
            </label>
          ))
        )}
      </fieldset>
      <p className={`text-sm ${mutedClass}`}>
        Scores come from the ski days each player logs. Joining shares only your
        score in this challenge.
      </p>
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        Start challenge
      </button>
      <p role="status" className="text-sm">
        {state.status === "error" && (
          <span className="text-red-700 dark:text-red-300">
            {state.message}
          </span>
        )}
      </p>
    </form>
  );
}
