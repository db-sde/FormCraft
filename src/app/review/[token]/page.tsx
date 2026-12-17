import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { reviewPage } from "@/domains/approvals/pages";
import { ReviewDecision } from "@/components/approvals/review-decision";

/**
 * An approver's private page (P3 spec 26), from the "Review and decide"
 * button. Opening it decides nothing; the buttons post. The proxy sends
 * it with no Referer, never cached or indexed.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review and decide",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6">
      <div
        data-testid="review-notice"
        className="bg-card max-w-md rounded-[18px] border p-7 text-center"
      >
        <h1 className="text-[20px] font-bold">{title}</h1>
        <p className="text-muted-foreground mt-2 text-[14px]">{body}</p>
      </div>
    </main>
  );
}

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const page = await reviewPage(createAdminClient(), token);
  if (page.state === "invalid") {
    return (
      <Notice
        title="This link isn't valid"
        body="Check that you opened the whole link from the email."
      />
    );
  }
  if (page.state === "done") {
    return <Notice title="No decision needed" body={page.message ?? ""} />;
  }
  return (
    <main className="min-h-dvh bg-[#f6f4f1] px-4 py-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4">
        <header className="flex flex-col gap-1">
          <p className="text-muted-foreground text-[13px]">
            {page.workspaceName ? `${page.workspaceName} · ` : ""}
            {page.formTitle}
          </p>
          <h1 className="text-[22px] leading-tight font-bold">{page.formTitle}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
            <span
              data-testid="review-step"
              className="rounded-full border border-[#17181c] bg-[#fff6d6] px-2.5 py-0.5 font-semibold"
            >
              Step {page.step} of {page.steps}: {page.stepName}
            </span>
            <span className="text-muted-foreground">
              {page.mode === "all" ? "Everyone approves" : "Any one approver decides"}
            </span>
            {page.round > 1 && (
              <span className="text-muted-foreground">· Round {page.round}</span>
            )}
          </div>
        </header>

        <section className="bg-card rounded-[14px] border border-[#17181c] px-[18px] py-4">
          <p className="text-[15px] font-semibold">{page.respondent}</p>
          {page.submittedAt && (
            <p className="text-muted-foreground text-[13px]">
              Sent {when.format(new Date(page.submittedAt))}
            </p>
          )}
          <dl className="mt-3 flex flex-col gap-3" data-testid="review-answers">
            {page.answers.map((a, i) => (
              <div key={i} className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground text-[12.5px]">{a.label}</dt>
                <dd className="text-[15px] break-words whitespace-pre-wrap">{a.value}</dd>
              </div>
            ))}
          </dl>
          {page.files.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 text-[14px]">
              {page.files.map((f, i) => (
                <li key={i}>
                  {f.url ? (
                    <a href={f.url} rel="noreferrer" className="font-semibold underline">
                      {f.name}
                    </a>
                  ) : (
                    f.name
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {(page.history.length > 0 || page.waiting.length > 0) && (
          <section className="bg-card rounded-[14px] border border-[#17181c] px-[18px] py-4">
            <h2 className="text-[15px] font-semibold">Earlier decisions</h2>
            <ol className="mt-2 flex flex-col gap-2.5" data-testid="review-history">
              {page.history.map((h, i) => (
                <li key={i} className="text-[14px]">
                  <p className="font-medium">{h.text}</p>
                  <p className="text-muted-foreground text-[12.5px]">
                    {h.step ? `Step ${h.step} · ` : ""}
                    {when.format(new Date(h.at))}
                  </p>
                  {h.comment && <p className="mt-0.5 text-[14px]">{h.comment}</p>}
                </li>
              ))}
              {page.waiting.map((name) => (
                <li key={name} className="text-muted-foreground text-[14px]">
                  {name} hasn&apos;t decided yet.
                </li>
              ))}
            </ol>
          </section>
        )}

        <ReviewDecision token={token} />
      </div>
    </main>
  );
}
