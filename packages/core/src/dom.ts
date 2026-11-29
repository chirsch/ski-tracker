// Small DOM wrapper so adapters don't depend on a specific HTML parser.
// linkedom is pure JS and runs in Node (Next.js, Vitest) and in Deno
// (Edge Functions, via `npm:linkedom`). Swap the implementation here if needed.
import { DOMParser } from "linkedom";

/** The subset of the DOM Element API that adapters may use. */
export interface HtmlElement {
  readonly textContent: string | null;
  readonly className: string;
  readonly parentElement: HtmlElement | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): HtmlElement | null;
  querySelectorAll(
    selector: string,
  ): Iterable<HtmlElement> & { readonly length: number };
  closest(selector: string): HtmlElement | null;
}

export function parseHtml(html: string): HtmlElement {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc as unknown as HtmlElement;
}

/** Text content with whitespace collapsed and trimmed; null when empty. */
export function text(el: HtmlElement | null | undefined): string | null {
  if (!el) return null;
  const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}
