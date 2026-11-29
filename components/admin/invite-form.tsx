"use client";

import { useActionState } from "react";
import { inviteMember, type ActionState } from "@/app/admin/actions";
import { inputClass, primaryButtonClass } from "./ui";

export function InviteForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    inviteMember,
    { status: "idle" },
  );
  return (
    <form
      key={state.status === "done" ? state.message : "form"}
      action={action}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-64 flex-1 space-y-1">
          <span className="text-sm font-medium">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="off"
            required
            className={inputClass}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Role</span>
          <select name="role" defaultValue="member" className={inputClass}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Inviting…" : "Invite"}
        </button>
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
    </form>
  );
}
