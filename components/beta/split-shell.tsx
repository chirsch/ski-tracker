import type { ReactNode } from "react";

/**
 * Two columns on wide screens: the mountain list stays put on the left while
 * the right side scrolls. On phones it is one or the other: the list at
 * /beta, a mountain once one is picked (the panel carries data-beta-picked;
 * see globals.css).
 */
export function SplitShell({
  rail,
  children,
}: {
  rail: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      data-full-bleed
      className="beta-shell mx-auto w-full max-w-[96rem] lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]"
    >
      <aside className="beta-rail lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-black/[0.07] dark:lg:border-white/[0.08]">
        {rail}
      </aside>
      <div className="beta-main min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {children}
      </div>
    </div>
  );
}
