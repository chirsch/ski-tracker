import Link from "next/link";
import { mutedClass } from "@/components/admin/ui";
import type { FriendTotal } from "@/lib/ski-days/friends";
import { DisplayNameForm } from "./display-name-form";

/**
 * Days this season per member, you highlighted. Plain HTML bars like the
 * days-per-mountain chart, so it reflows to any width.
 */
export function FriendsChart({
  totals,
  myName,
}: {
  totals: FriendTotal[];
  myName: string | null;
}) {
  const others = totals.filter((t) => !t.isMe);
  const max = Math.max(1, ...totals.map((t) => t.days));
  return (
    <figure className="space-y-3" aria-labelledby="friends-chart-title">
      <figcaption id="friends-chart-title" className="text-lg font-semibold">
        Friends this season
      </figcaption>
      {others.length === 0 ? (
        <p className={`text-sm ${mutedClass}`}>
          No friends have shared a day this season yet.{" "}
          <Link href="/friends" className="underline underline-offset-2">
            Find friends
          </Link>
        </p>
      ) : (
        <ul className="max-w-2xl space-y-0.5">
          {totals.map((t) => {
            const label = `${t.name}: ${t.days} ${t.days === 1 ? "day" : "days"} at ${t.mountains} ${t.mountains === 1 ? "mountain" : "mountains"}`;
            return (
              <li
                key={t.userId}
                className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]"
              >
                <span
                  className={`truncate ${t.isMe ? "font-semibold" : ""}`}
                  title={t.name}
                >
                  {t.name}
                </span>
                <div className="flex items-center gap-2" title={label}>
                  <div
                    role="img"
                    aria-label={label}
                    className="h-5 rounded-r"
                    style={{
                      width: `calc((100% - 2.5rem) * ${t.days / max})`,
                      minWidth: "4px",
                      background: t.isMe
                        ? "var(--chart-1)"
                        : "var(--chart-past)",
                    }}
                  />
                  <span className="tabular-nums" aria-hidden>
                    {t.days}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className={`text-sm ${mutedClass}`}>
        Shows friends and anyone sharing with all members.{" "}
        <Link href="/friends" className="underline underline-offset-2">
          Friends and sharing
        </Link>
      </p>
      <DisplayNameForm current={myName} />
    </figure>
  );
}
