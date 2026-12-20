"use server";

import { revalidatePath } from "next/cache";
import { parseAccessRequest } from "@/lib/access/request";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export type RequestState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done" };

export async function requestAccess(
  _prev: RequestState,
  formData: FormData,
): Promise<RequestState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in first." };
  const parsed = parseAccessRequest(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message };

  const supabase = await createClient();
  const { error } = await supabase.schema("ski").rpc("request_access", {
    p_name: parsed.value.name,
    p_note: parsed.value.note,
  });
  if (error) {
    console.error("request_access failed:", error.code, error.message);
    if (error.code === "23505")
      return {
        status: "error",
        message: "You already have access. Reload the page.",
      };
    return {
      status: "error",
      message: "Couldn't send the request. Try again.",
    };
  }
  revalidatePath("/no-access");
  return { status: "done" };
}
