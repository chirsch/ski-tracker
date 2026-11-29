import type { ReactNode } from "react";

export function AuthPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto max-w-sm space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {intro && <p className="text-black/60 dark:text-white/60">{intro}</p>}
      </div>
      {children}
    </section>
  );
}
