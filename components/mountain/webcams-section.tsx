import type { WebcamRow } from "@/lib/mountain/types";

const muted = "text-black/60 dark:text-white/60";

/**
 * Links to the resort's own webcam pages. A still image shows only when an
 * admin has set one the resort allows embedding; otherwise it's a link.
 */
export function WebcamsSection({
  webcams,
  name,
}: {
  webcams: WebcamRow[];
  name: string;
}) {
  return (
    <section aria-labelledby="webcams" className="space-y-2">
      <h2 id="webcams" className="text-xl font-semibold">
        Webcams
      </h2>
      {webcams.length ? (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {webcams.map((w) => (
              <li key={w.id}>
                <a
                  href={w.page_url}
                  target="_blank"
                  rel="noreferrer"
                  className="group block overflow-hidden rounded-lg border border-black/10 hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
                >
                  {w.image_url && (
                    // A remote still from the resort; next/image would need
                    // every resort's host in next.config.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={w.image_url}
                      alt={`${name} ${w.label} webcam`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="aspect-video w-full bg-black/5 object-cover dark:bg-white/5"
                    />
                  )}
                  <span className="flex items-center justify-between gap-2 p-3">
                    <span className="font-medium">{w.label}</span>
                    <span
                      className={`text-sm ${muted} group-hover:underline`}
                      aria-hidden="true"
                    >
                      Watch ↗
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className={`text-sm ${muted}`}>
            Opens the resort&apos;s webcam page.
          </p>
        </>
      ) : (
        <p className={muted}>No webcams listed for this mountain yet.</p>
      )}
    </section>
  );
}
