import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestAccessForm } from "@/components/access/request-access-form";
import type { AccessRequestStatus } from "@/lib/access/request";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Request access · Ski Tracker" };

const muted = "text-black/60 dark:text-white/60";

type OwnRequest = {
  name: string;
  note: string | null;
  status: AccessRequestStatus;
  created_at: string;
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

async function RequestStatus() {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("ski")
    .from("access_requests")
    .select("name, note, status, created_at")
    .eq("user_id", user.id)
    .maybeSingle<OwnRequest>();
  if (error) console.error("access request lookup failed:", error.message);

  if (data?.status === "declined") {
    return (
      <p className={muted}>
        Your request from {dateFmt.format(new Date(data.created_at))}{" "}
        wasn&apos;t approved. If you think that&apos;s a mistake, ask Chris.
      </p>
    );
  }
  if (data?.status === "pending") {
    return (
      <div className="space-y-6">
        <p role="status" className="rounded-md bg-black/5 p-4 dark:bg-white/10">
          Request sent {dateFmt.format(new Date(data.created_at))}. Once Chris
          approves it, reload this page to get in.
        </p>
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Change your request
          </summary>
          <div className="pt-4">
            <RequestAccessForm
              defaults={{ name: data.name, note: data.note }}
            />
          </div>
        </details>
      </div>
    );
  }
  return <RequestAccessForm />;
}

export default function NoAccessPage() {
  return (
    <section className="mx-auto max-w-md space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Request access</h1>
        <p className={muted}>
          You&apos;re signed in, but this account doesn&apos;t have access to
          Ski Tracker yet. Tell Chris who you are, and you&apos;ll be let in
          once the request is approved.
        </p>
      </div>
      <Suspense fallback={<p className={muted}>Loading…</p>}>
        <RequestStatus />
      </Suspense>
    </section>
  );
}
