"use server";

import { adapters } from "@ski/core";
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/admin/access";
import {
  parseInviteForm,
  parseMountainForm,
  type FieldErrors,
} from "@/lib/admin/forms";
import { siteOrigin } from "@/lib/auth/origin";
import { APP_ID } from "@/lib/supabase/env";

export type ActionState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      fieldErrors?: FieldErrors;
      /** What was submitted, so the form can show it again. */
      values?: Record<string, string>;
    }
  | { status: "done"; message: string };

export type ScrapeState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; result: unknown };

const NOT_ADMIN = {
  status: "error",
  message: "Only Ski Tracker admins can do that.",
} as const satisfies ActionState;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

export async function addMountain(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getAdminContext();
  if (!ctx) return NOT_ADMIN;

  const values = Object.fromEntries(
    [...formData.entries()].flatMap(([k, v]) =>
      typeof v === "string" && !k.startsWith("$") ? [[k, v]] : [],
    ),
  );
  const parsed = parseMountainForm(formData, Object.keys(adapters));
  if (!parsed.ok)
    return {
      status: "error",
      message: "Fix the highlighted fields.",
      fieldErrors: parsed.errors,
      values,
    };

  const { error } = await ctx.supabase
    .schema("ski")
    .from("mountains")
    .insert(parsed.value);
  if (error) {
    console.error("add mountain failed:", error.code, error.message);
    if (error.code === "23505")
      return {
        status: "error",
        message: "A mountain with that slug already exists.",
        fieldErrors: { slug: "Already taken." },
        values,
      };
    if (error.code === "42501") return NOT_ADMIN;
    return { status: "error", message: "Couldn't add the mountain.", values };
  }
  revalidatePath("/admin");
  return { status: "done", message: `Added ${parsed.value.name}.` };
}

export async function setMountainActive(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const id = Number(field(formData, "id"));
  if (!Number.isInteger(id)) return;
  const { error } = await ctx.supabase
    .schema("ski")
    .from("mountains")
    .update({ active: field(formData, "active") === "true" })
    .eq("id", id);
  if (error) console.error("toggle mountain failed:", error.message);
  revalidatePath("/admin");
}

export async function testScrape(
  _prev: ScrapeState,
  formData: FormData,
): Promise<ScrapeState> {
  const ctx = await getAdminContext();
  if (!ctx) return { status: "error", message: NOT_ADMIN.message };
  const slug = field(formData, "slug");
  if (!/^[a-z0-9-]+$/.test(slug))
    return { status: "error", message: "Unknown mountain." };

  // A dry run parses the page and returns the result without writing
  // anything. The function checks the caller is a ski admin (T5).
  const { data, error } = await ctx.supabase.functions.invoke(
    `ingest?mountain=${encodeURIComponent(slug)}&dry=1`,
    { method: "POST" },
  );
  if (!error) return { status: "done", result: data };

  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    let body = "";
    try {
      body = (await res.text()).slice(0, 500);
    } catch {}
    console.error("ingest dry run failed:", res.status, body);
    if (res.status === 404)
      return {
        status: "error",
        message: "The ingest function isn't deployed yet.",
      };
    if (res.status === 401 || res.status === 403)
      return {
        status: "error",
        message: "The ingest function refused the request.",
      };
    return {
      status: "error",
      message: `The ingest function returned ${res.status}${body ? `: ${body}` : "."}`,
    };
  }
  if (
    error instanceof FunctionsRelayError ||
    error instanceof FunctionsFetchError
  ) {
    console.error("ingest dry run failed:", error.message);
    return { status: "error", message: "Couldn't reach the ingest function." };
  }
  console.error("ingest dry run failed:", error);
  return { status: "error", message: "The test scrape failed." };
}

export async function inviteMember(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getAdminContext();
  if (!ctx) return NOT_ADMIN;

  const parsed = parseInviteForm(formData);
  if (!parsed.ok)
    return {
      status: "error",
      message: Object.values(parsed.errors)[0],
      fieldErrors: parsed.errors,
    };
  const { email, role } = parsed.value;

  const { data: members } = await ctx.supabase
    .schema("ski")
    .rpc("list_members");
  if (
    Array.isArray(members) &&
    members.some((m: { email: string | null }) => m.email === email)
  ) {
    return { status: "error", message: `${email} is already a member.` };
  }

  const { error } = await ctx.supabase.from("app_invites").insert({
    app_id: APP_ID,
    email,
    role,
    invited_by: ctx.user.id,
  });
  if (error) {
    console.error("invite failed:", error.code, error.message);
    if (error.code === "23505")
      return { status: "error", message: `${email} already has an invite.` };
    if (error.code === "42501") return NOT_ADMIN;
    return { status: "error", message: "Couldn't create the invite." };
  }
  revalidatePath("/admin");
  const signup = new URL("/signup", await siteOrigin()).toString();
  return {
    status: "done",
    message: `Invited ${email} as ${role}. No email is sent: ask them to create an account at ${signup} with that address, or sign in if they already use it.`,
  };
}

export async function revokeMember(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const userId = field(formData, "user_id");
  if (!userId || userId === ctx.user.id) return;
  const { error } = await ctx.supabase
    .from("app_members")
    .delete()
    .eq("app_id", APP_ID)
    .eq("user_id", userId);
  if (error) console.error("revoke failed:", error.message);
  revalidatePath("/admin");
}

export async function cancelInvite(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const id = field(formData, "id");
  if (!id) return;
  const { error } = await ctx.supabase
    .from("app_invites")
    .delete()
    .eq("app_id", APP_ID)
    .eq("id", id)
    .is("accepted_at", null);
  if (error) console.error("cancel invite failed:", error.message);
  revalidatePath("/admin");
}

/** Approves (makes them a member) or declines a pending access request. */
export async function decideAccessRequest(formData: FormData): Promise<void> {
  const ctx = await getAdminContext();
  if (!ctx) return;
  const userId = field(formData, "user_id");
  const decision = field(formData, "decision");
  if (!userId || (decision !== "approve" && decision !== "decline")) return;
  const { error } = await ctx.supabase
    .schema("ski")
    .rpc("decide_access_request", {
      p_user_id: userId,
      p_approve: decision === "approve",
    });
  if (error) console.error("decide access request failed:", error.message);
  revalidatePath("/admin");
}
