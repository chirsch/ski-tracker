import { adapters } from "@ski/core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { InviteForm } from "@/components/admin/invite-form";
import { MountainForm } from "@/components/admin/mountain-form";
import { TestScrape } from "@/components/admin/test-scrape";
import {
  WebcamsEditor,
  type AdminWebcamRow,
} from "@/components/admin/webcams-editor";
import { buttonClass, mutedClass } from "@/components/admin/ui";
import { atLeast, getAdminContext, type AppRole } from "@/lib/admin/access";
import { APP_ID } from "@/lib/supabase/env";
import {
  cancelInvite,
  decideAccessRequest,
  revokeMember,
  setMountainActive,
} from "./actions";

export const metadata: Metadata = { title: "Admin · Ski Tracker" };

type MountainRow = {
  id: number;
  slug: string;
  name: string;
  state: string;
  adapter: string;
  active: boolean;
  conditions_url: string;
};
type MemberRow = {
  user_id: string;
  email: string | null;
  role: AppRole;
  created_at: string;
};
type AccessRequestRow = {
  user_id: string;
  email: string;
  name: string;
  note: string | null;
  created_at: string;
};
type InviteRow = {
  id: string;
  email: string;
  role: AppRole;
  created_at: string;
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "America/New_York",
});

export default function AdminPage() {
  return (
    <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
      <Admin />
    </Suspense>
  );
}

async function Admin() {
  const ctx = await getAdminContext();
  if (!ctx) notFound();
  const { supabase } = ctx;

  const [mountains, members, invites, webcams, requests] = await Promise.all([
    supabase
      .schema("ski")
      .from("mountains")
      .select("id, slug, name, state, adapter, active, conditions_url")
      .order("name"),
    supabase.schema("ski").rpc("list_members"),
    supabase
      .from("app_invites")
      .select("id, email, role, created_at")
      .eq("app_id", APP_ID)
      .is("accepted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .schema("ski")
      .from("mountain_webcams")
      .select("id, mountain_id, label, page_url, image_url, sort")
      .order("sort")
      .order("id"),
    supabase.schema("ski").rpc("list_access_requests"),
  ]);
  for (const [what, r] of [
    ["mountains", mountains],
    ["members", members],
    ["invites", invites],
    ["webcams", webcams],
    ["access requests", requests],
  ] as const) {
    if (r.error)
      console.error(`admin: loading ${what} failed:`, r.error.message);
  }

  return (
    <div className="space-y-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Admin</h1>
        <p className="text-sm">
          <Link href="/admin/go-score" className="underline underline-offset-2">
            Go-day score simulator
          </Link>
        </p>
      </div>

      <section className="space-y-4" aria-labelledby="requests-heading">
        <h2 id="requests-heading" className="text-xl font-semibold">
          Access requests
        </h2>
        <AccessRequests
          rows={(requests.data ?? []) as AccessRequestRow[]}
          failed={Boolean(requests.error)}
        />
      </section>

      <section className="space-y-4" aria-labelledby="mountains-heading">
        <h2 id="mountains-heading" className="text-xl font-semibold">
          Mountains
        </h2>
        <Mountains
          rows={(mountains.data ?? []) as MountainRow[]}
          failed={Boolean(mountains.error)}
          webcams={(webcams.data ?? []) as AdminWebcamRow[]}
        />
        <details className="rounded-md border border-black/10 p-4 dark:border-white/10">
          <summary className="cursor-pointer font-medium">
            Add a mountain
          </summary>
          <div className="pt-4">
            <MountainForm adapters={Object.keys(adapters)} />
          </div>
        </details>
      </section>

      <section className="space-y-4" aria-labelledby="members-heading">
        <h2 id="members-heading" className="text-xl font-semibold">
          Members
        </h2>
        <Members
          rows={(members.data ?? []) as MemberRow[]}
          failed={Boolean(members.error)}
          selfId={ctx.user.id}
          isOwner={atLeast(ctx.role, "owner")}
        />
        <h3 className="font-semibold">Invite a friend</h3>
        <InviteForm />
        <Invites rows={(invites.data ?? []) as InviteRow[]} />
      </section>
    </div>
  );
}

function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      Couldn&apos;t load {what}. Reload to try again.
    </p>
  );
}

function Mountains({
  rows,
  failed,
  webcams,
}: {
  rows: MountainRow[];
  failed: boolean;
  webcams: AdminWebcamRow[];
}) {
  if (failed) return <LoadError what="the mountains" />;
  if (!rows.length) return <p className={mutedClass}>No mountains yet.</p>;
  return (
    <ul className="divide-y divide-black/10 rounded-md border border-black/10 dark:divide-white/10 dark:border-white/10">
      {rows.map((m) => (
        <li key={m.id} className="space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">
                {m.name}{" "}
                <span className={`text-sm font-normal ${mutedClass}`}>
                  {m.slug} · {m.state} · {m.adapter}
                </span>
              </p>
              <a
                href={m.conditions_url}
                target="_blank"
                rel="noreferrer"
                className={`text-sm underline ${mutedClass}`}
              >
                Conditions page
              </a>
            </div>
            <form
              action={setMountainActive}
              className="flex items-center gap-3"
            >
              <span
                className={`text-sm ${m.active ? "text-green-700 dark:text-green-400" : mutedClass}`}
              >
                {m.active ? "Active" : "Paused"}
              </span>
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="active" value={String(!m.active)} />
              <button
                type="submit"
                className={buttonClass}
                aria-label={`${m.active ? "Pause" : "Resume"} ${m.name}`}
              >
                {m.active ? "Pause" : "Resume"}
              </button>
            </form>
          </div>
          <TestScrape slug={m.slug} name={m.name} />
          <WebcamsEditor
            mountainId={m.id}
            mountainName={m.name}
            webcams={webcams.filter((w) => w.mountain_id === m.id)}
          />
        </li>
      ))}
    </ul>
  );
}

function Members({
  rows,
  failed,
  selfId,
  isOwner,
}: {
  rows: MemberRow[];
  failed: boolean;
  selfId: string;
  isOwner: boolean;
}) {
  if (failed) return <LoadError what="the members" />;
  return (
    <ul className="divide-y divide-black/10 rounded-md border border-black/10 dark:divide-white/10 dark:border-white/10">
      {rows.map((m) => {
        const self = m.user_id === selfId;
        const canRevoke = !self && (isOwner || m.role !== "owner");
        return (
          <li
            key={m.user_id}
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div>
              <p className="font-medium">
                {m.email ?? m.user_id}
                {self && <span className={mutedClass}> (you)</span>}
              </p>
              <p className={`text-sm ${mutedClass}`}>
                {m.role} · since {dateFmt.format(new Date(m.created_at))}
              </p>
            </div>
            {canRevoke && (
              <form action={revokeMember}>
                <input type="hidden" name="user_id" value={m.user_id} />
                <ConfirmButton
                  confirm={`Remove ${m.email ?? "this member"} from Ski Tracker?`}
                  label={`Revoke ${m.email ?? m.user_id}`}
                >
                  Revoke
                </ConfirmButton>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Invites({ rows }: { rows: InviteRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Pending invites</h3>
      <p className={`text-sm ${mutedClass}`}>
        These turn into memberships when the person signs up or signs in with
        that email.
      </p>
      <ul className="divide-y divide-black/10 rounded-md border border-black/10 dark:divide-white/10 dark:border-white/10">
        {rows.map((i) => (
          <li
            key={i.id}
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div>
              <p className="font-medium">{i.email}</p>
              <p className={`text-sm ${mutedClass}`}>
                {i.role} · invited {dateFmt.format(new Date(i.created_at))}
              </p>
            </div>
            <form action={cancelInvite}>
              <input type="hidden" name="id" value={i.id} />
              <ConfirmButton
                confirm={`Cancel the invite for ${i.email}?`}
                label={`Cancel invite for ${i.email}`}
              >
                Cancel
              </ConfirmButton>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccessRequests({
  rows,
  failed,
}: {
  rows: AccessRequestRow[];
  failed: boolean;
}) {
  if (failed) return <LoadError what="access requests" />;
  if (!rows.length)
    return <p className={mutedClass}>No one is waiting for access.</p>;
  return (
    <ul className="divide-y divide-black/10 rounded-md border border-black/10 dark:divide-white/10 dark:border-white/10">
      {rows.map((r) => (
        <li
          key={r.user_id}
          className="flex flex-wrap items-start justify-between gap-3 p-4"
        >
          <div className="min-w-0 space-y-1">
            <p className="font-medium">
              {r.name} <span className={mutedClass}>· {r.email}</span>
            </p>
            {r.note && <p className="text-sm whitespace-pre-line">{r.note}</p>}
            <p className={`text-sm ${mutedClass}`}>
              Asked {dateFmt.format(new Date(r.created_at))}
            </p>
          </div>
          <div className="flex gap-2">
            <form action={decideAccessRequest}>
              <input type="hidden" name="user_id" value={r.user_id} />
              <input type="hidden" name="decision" value="approve" />
              <button
                type="submit"
                aria-label={`Approve ${r.email}`}
                className={buttonClass}
              >
                Approve
              </button>
            </form>
            <form action={decideAccessRequest}>
              <input type="hidden" name="user_id" value={r.user_id} />
              <input type="hidden" name="decision" value="decline" />
              <ConfirmButton
                confirm={`Decline ${r.email}? They can't ask again.`}
                label={`Decline ${r.email}`}
              >
                Decline
              </ConfirmButton>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}
