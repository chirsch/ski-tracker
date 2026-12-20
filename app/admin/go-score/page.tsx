import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GoScoreSimulator } from "@/components/admin/go-score-simulator";
import { mutedClass } from "@/components/admin/ui";
import { getAdminContext } from "@/lib/admin/access";
import { simMountains } from "@/lib/admin/go-score";
import { loadCompareRows } from "@/lib/compare/data";

export const metadata: Metadata = {
  title: "Go-day score simulator · Admin · Ski Tracker",
};

export default function GoScoreSimulatorPage() {
  return (
    <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
      <Simulator />
    </Suspense>
  );
}

async function Simulator() {
  if (!(await getAdminContext())) notFound();
  const result = await loadCompareRows();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-sm">
          <Link href="/admin" className="underline underline-offset-2">
            Admin
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">Go-day score simulator</h1>
        <p className={`text-sm ${mutedClass}`}>
          Change the weights and curves to see how every mountain would score on
          today&apos;s real conditions and forecast.{" "}
          <Link href="/go-score" className="underline underline-offset-2">
            How the score works
          </Link>
        </p>
      </div>
      {result.ok ? (
        <GoScoreSimulator mountains={simMountains(result.rows, result.now)} />
      ) : (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {result.message} Try reloading the page.
        </p>
      )}
    </div>
  );
}
