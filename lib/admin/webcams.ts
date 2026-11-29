/**
 * Validation and ordering for the admin webcam editor. Plain functions so
 * they can be unit tested; the database checks the URLs and label again.
 */
import type { FieldErrors, Parsed } from "./forms";

export type WebcamInput = {
  label: string;
  page_url: string;
  image_url: string | null;
};

type Source = { get(name: string): unknown };

function text(src: Source, name: string): string {
  const v = src.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function url(value: string, protocols: string[]): boolean {
  if (/\s/.test(value)) return false;
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function parseWebcamForm(src: Source): Parsed<WebcamInput> {
  const errors: FieldErrors = {};

  const label = text(src, "label");
  if (!label) errors.label = "Enter a name, like Summit.";
  else if (label.length > 80) errors.label = "Keep it under 80 characters.";

  const page_url = text(src, "page_url");
  if (!url(page_url, ["https:", "http:"]))
    errors.page_url = "Enter the full URL of the resort's webcam page.";

  const imageRaw = text(src, "image_url");
  if (imageRaw && !url(imageRaw, ["https:"]))
    errors.image_url = "Use an https image URL, or leave it blank.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { label, page_url, image_url: imageRaw || null } };
}

export type Direction = "up" | "down";

/**
 * Moves one webcam a place up or down and returns the new `sort` for every
 * row whose value changes. Sorts are renumbered 0..n-1 in the current order
 * (by sort, then id), so old ties and gaps get fixed along the way.
 */
export function moveWebcam(
  rows: readonly { id: number; sort: number }[],
  id: number,
  dir: Direction,
): { id: number; sort: number }[] {
  const ordered = [...rows].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const i = ordered.findIndex((r) => r.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < ordered.length)
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  return ordered.flatMap((r, sort) =>
    r.sort === sort ? [] : [{ id: r.id, sort }],
  );
}
