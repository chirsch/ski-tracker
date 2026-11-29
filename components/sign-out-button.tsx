"use client";

import { signOut } from "@/app/auth/actions";
import { clearOfflineData } from "@/lib/pwa/offline-data";

/**
 * Signs out and deletes the pages saved for offline use. The sign-in page
 * clears them again, which covers sign-outs that happen without JavaScript.
 */
export function SignOutButton() {
  return (
    <form action={signOut} onSubmit={() => void clearOfflineData()}>
      <button
        type="submit"
        className="rounded-md border border-black/20 px-2 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
      >
        Sign out
      </button>
    </form>
  );
}
