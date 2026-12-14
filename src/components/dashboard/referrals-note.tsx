import Link from "next/link";
import type { Referrals } from "@/domains/flywheel/server";

/**
 * "Your forms are spreading the word" (growth flywheel v1, part 5, screen
 * 07, left side): how many people started their own Haikuform this month
 * after filling in one of this workspace's forms, by form. Only shown
 * once there's at least one. Numbers only, never who.
 */
export function ReferralsNote({ referrals }: { referrals: Referrals }) {
  if (referrals.total < 1) return null;
  const n = referrals.total;
  return (
    <section
      aria-labelledby="referrals-heading"
      data-testid="referrals-note"
      className="bg-card border-border mb-4 flex flex-col gap-4 rounded-[18px] border p-5 sm:p-6"
    >
      <h2 id="referrals-heading" className="text-muted-foreground text-[13px] font-bold">
        Your forms are spreading the word
      </h2>
      <p className="flex items-center gap-4">
        <span className="text-[44px] leading-none font-bold tabular-nums">{n}</span>
        <span className="text-muted-foreground max-w-[340px] text-[14.5px] leading-snug">
          {n === 1 ? "person" : "people"} started their own Haikuform this month after
          filling in one of yours
        </span>
      </p>
      {referrals.forms.length > 0 && (
        <ul className="divide-border border-border divide-y border-t">
          {referrals.forms.slice(0, 5).map((form) => (
            <li
              key={form.formId}
              className="flex items-center justify-between gap-3 py-3"
            >
              <Link
                href={`/forms/${form.formId}/responses`}
                className="fc-focus min-w-0 truncate text-[14.5px] hover:underline"
              >
                {form.title}
              </Link>
              <span className="text-[14.5px] font-bold tabular-nums">{form.count}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
