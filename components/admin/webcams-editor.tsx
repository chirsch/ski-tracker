import { deleteWebcam, reorderWebcam } from "@/app/admin/webcam-actions";
import { ConfirmButton } from "./confirm-button";
import { buttonClass, mutedClass } from "./ui";
import { WebcamForm } from "./webcam-form";

export type AdminWebcamRow = {
  id: number;
  mountain_id: number;
  label: string;
  page_url: string;
  image_url: string | null;
  sort: number;
};

function MoveButton({
  mountainId,
  webcam,
  dir,
  disabled,
}: {
  mountainId: number;
  webcam: AdminWebcamRow;
  dir: "up" | "down";
  disabled: boolean;
}) {
  return (
    <form action={reorderWebcam}>
      <input type="hidden" name="mountain_id" value={mountainId} />
      <input type="hidden" name="id" value={webcam.id} />
      <input type="hidden" name="dir" value={dir} />
      <button
        type="submit"
        disabled={disabled}
        className={buttonClass}
        aria-label={`Move ${webcam.label} ${dir}`}
      >
        {dir === "up" ? "↑" : "↓"}
      </button>
    </form>
  );
}

/** The webcam list for one mountain on /admin: add, edit, reorder, remove. */
export function WebcamsEditor({
  mountainId,
  mountainName,
  webcams,
}: {
  mountainId: number;
  mountainName: string;
  /** Already in display order. */
  webcams: AdminWebcamRow[];
}) {
  return (
    <details className="rounded-md border border-black/10 p-3 dark:border-white/10">
      <summary className="cursor-pointer text-sm font-medium">
        Webcams ({webcams.length})
      </summary>
      <div className="space-y-4 pt-3">
        {webcams.length ? (
          <ol className="divide-y divide-black/10 dark:divide-white/10">
            {webcams.map((w, i) => (
              <li key={w.id} className="space-y-2 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{w.label}</p>
                    <a
                      href={w.page_url}
                      target="_blank"
                      rel="noreferrer"
                      className={`text-sm break-all underline ${mutedClass}`}
                    >
                      {w.page_url}
                    </a>
                    {w.image_url && (
                      <p className={`text-sm ${mutedClass}`}>
                        Shows a still image
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <MoveButton
                      mountainId={mountainId}
                      webcam={w}
                      dir="up"
                      disabled={i === 0}
                    />
                    <MoveButton
                      mountainId={mountainId}
                      webcam={w}
                      dir="down"
                      disabled={i === webcams.length - 1}
                    />
                    <form action={deleteWebcam}>
                      <input type="hidden" name="id" value={w.id} />
                      <ConfirmButton
                        confirm={`Remove the ${w.label} webcam from ${mountainName}?`}
                        label={`Remove ${w.label} webcam`}
                      >
                        Remove
                      </ConfirmButton>
                    </form>
                  </div>
                </div>
                <details>
                  <summary className={`cursor-pointer text-sm ${mutedClass}`}>
                    Edit
                  </summary>
                  <div className="pt-2">
                    <WebcamForm mountainId={mountainId} webcam={w} />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <p className={`text-sm ${mutedClass}`}>No webcams yet.</p>
        )}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">Add a webcam</h4>
          <WebcamForm mountainId={mountainId} />
        </div>
      </div>
    </details>
  );
}
