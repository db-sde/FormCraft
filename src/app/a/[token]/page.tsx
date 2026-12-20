import type { Metadata } from "next";
import { LocalTime } from "@/components/local-time";
import { createAdminClient } from "@/lib/supabase/admin";
import { statusPage } from "@/domains/approvals/pages";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { headers } from "next/headers";

/**
 * A respondent's approval status page (P3 spec 26), linked from the
 * ending page and their emails: where the response stands, the dates,
 * and comments the approvers shared. Never anyone's email. On the app
 * and on a form's own domain; the proxy sends it with no Referer.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Approval status",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const TONE: Record<string, string> = {
  in_review: "bg-[#fff6d6]",
  changes_requested: "bg-[#fdecc8]",
  approved: "bg-[#e3f1dd]",
  rejected: "bg-[#fbe0dc]",
  cancelled: "bg-[#ecebe8]",
};

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6">
      <div className="bg-card max-w-md rounded-[18px] border p-7 text-center">
        <h1 className="text-[20px] font-bold">{title}</h1>
        <p className="text-muted-foreground mt-2 text-[14px]">{body}</p>
      </div>
    </main>
  );
}

export default async function ApprovalStatusPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();
  const h = await headers();
  const ip =
    h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await hitRateLimit(admin, `approval-status-ip:${ip}`, 60, 60_000)).allowed) {
    return <Notice title="Too many requests" body="Wait a minute and try again." />;
  }
  const page = await statusPage(admin, token);
  if (page.state === "invalid") {
    return (
      <Notice
        title="This link isn't valid"
        body="Check that you opened the whole link from your email."
      />
    );
  }
  return (
    <main className="min-h-dvh bg-[#f6f4f1] px-4 py-8 sm:py-12">
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
        <header>
          <p className="text-muted-foreground text-[13px]">Your response to</p>
          <h1 className="text-[22px] leading-tight font-bold">{page.formTitle}</h1>
        </header>
        <section className="bg-card flex flex-col gap-2 rounded-[14px] border border-[#17181c] px-[18px] py-4">
          <span
            data-testid="approval-status"
            className={`w-fit rounded-full border border-[#17181c] px-2.5 py-0.5 text-[13px] font-semibold ${TONE[page.status] ?? ""}`}
          >
            {page.statusLabel}
          </span>
          {page.where && (
            <p data-testid="approval-where" className="text-[17px] font-semibold">
              {page.where}
            </p>
          )}
          <p className="text-muted-foreground text-[13px]">
            {page.submittedAt && (
              <>
                Sent <LocalTime iso={page.submittedAt} />
              </>
            )}
            {page.decidedAt && (
              <>
                {" "}
                · Decided <LocalTime iso={page.decidedAt} />
              </>
            )}
          </p>
          {page.editUrl && (
            <a
              href={page.editUrl}
              data-testid="approval-edit"
              className="mt-1 w-fit rounded-md bg-[#17181c] px-3.5 py-2 text-[14px] font-semibold text-white"
            >
              Edit your response
            </a>
          )}
          {page.steps.length > 0 && (
            <ol className="mt-2 flex flex-col gap-1.5 text-[14px]">
              {page.steps.map((s) => (
                <li key={s.position} className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={`grid size-5 place-items-center rounded-full border border-[#17181c] text-[11px] font-bold ${
                      s.state === "done"
                        ? "bg-[#17181c] text-white"
                        : s.state === "current"
                          ? "bg-[#fff6d6]"
                          : "bg-white"
                    }`}
                  >
                    {s.number ?? "–"}
                  </span>
                  <span
                    className={
                      s.state === "waiting" || s.state === "skipped"
                        ? "text-muted-foreground"
                        : ""
                    }
                  >
                    {s.name}
                    {s.state === "skipped" && " · Skipped"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        {page.history.length > 0 && (
          <section className="bg-card rounded-[14px] border border-[#17181c] px-[18px] py-4">
            <h2 className="text-[15px] font-semibold">History</h2>
            <ol className="mt-2 flex flex-col gap-2.5" data-testid="approval-history">
              {page.history.map((e, i) => (
                <li key={i} className="text-[14px]">
                  <p className="font-medium">
                    {e.text}
                    {e.step ? ` · Step ${e.step}` : ""}
                  </p>
                  <p className="text-muted-foreground text-[12.5px]">
                    <LocalTime iso={e.at} />
                  </p>
                  {e.comment && <p className="mt-0.5">{e.comment}</p>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}
