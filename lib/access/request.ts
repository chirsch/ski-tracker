/** Limits on an access request. The database checks the same. */
export const NAME_MAX = 80;
export const NOTE_MAX = 500;

export type AccessRequestStatus = "pending" | "approved" | "declined";

export type AccessRequestInput = { name: string; note: string | null };

/** Reads and checks the request-access form. */
export function parseAccessRequest(
  formData: FormData,
): { ok: true; value: AccessRequestInput } | { ok: false; message: string } {
  const raw = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const name = raw("name");
  const note = raw("note");
  if (!name) return { ok: false, message: "Enter your name." };
  if (name.length > NAME_MAX)
    return {
      ok: false,
      message: `Keep your name under ${NAME_MAX} characters.`,
    };
  if (note.length > NOTE_MAX)
    return {
      ok: false,
      message: `Keep the note under ${NOTE_MAX} characters.`,
    };
  return { ok: true, value: { name, note: note || null } };
}
