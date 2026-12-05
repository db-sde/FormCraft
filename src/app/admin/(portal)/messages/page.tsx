import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { count, planName, plural, type Tone } from "@/lib/admin/format";
import { AdminTime } from "@/components/admin/admin-time";
import { Card, Empty, PageHead, Pill, SectionTitle } from "@/components/admin/ui";
import { DraftNoticeForm, NoticeActions } from "./notice-forms";

export const metadata: Metadata = { title: "Notices" };

type Notice = {
  id: string;
  kind: string;
  subject: string;
  body: string;
  audience: { type: string; plans?: string[]; ids?: string[] };
  recipients: number;
  status: "draft" | "sending" | "sent" | "cancelled";
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_by_name: string | null;
  sent: number;
  failed: number;
  waiting: number;
  pending_request: string | null;
};

const KIND: Record<string, string> = {
  incident: "Incident",
  billing: "Billing",
  policy: "Policy",
  service: "Service",
};

function audienceText(a: Notice["audience"]) {
  if (a.type === "all") return "every workspace owner";
  if (a.type === "plans")
    return `owners on ${(a.plans ?? []).map((p) => planName(p)).join(", ")}`;
  return `owners of ${plural(a.ids?.length ?? 0, "chosen workspace")}`;
}

function statusOf(m: Notice): { label: string; tone: Tone } {
  if (m.status === "draft")
    return m.pending_request
      ? { label: "Waiting for approval", tone: "warn" }
      : { label: "Draft", tone: "neutral" };
  if (m.status === "sending")
    return { label: `Sending: ${count(m.sent)} of ${count(m.recipients)}`, tone: "info" };
  if (m.status === "sent")
    return {
      label: `Sent to ${count(m.sent)} of ${count(m.recipients)}${m.failed ? `, ${count(m.failed)} failed` : ""}`,
      tone: m.failed ? "warn" : "good",
    };
  return { label: "Cancelled", tone: "neutral" };
}

/** Service notices to customers (admin handoff §6 Notices): each needs
 * someone else's approval, at most five start a day, and every recipient
 * is logged. Long text wraps; the kind is a label, not a prefix. */
export default async function NoticesPage() {
  await requireStaff("comms.send");
  const [list, plans] = await Promise.all([
    adminCall<{ messages: Notice[] }>("admin_message_list"),
    adminCall<{ plans: { id: string }[] }>("admin_list_plans"),
  ]);
  return (
    <>
      <PageHead
        crumbs={[{ label: "Trust and compliance" }, { label: "Notices" }]}
        title="Notices"
        subtitle="Service emails to workspace owners. Each one needs a second person's approval."
      />
      <DraftNoticeForm plans={plans.ok ? plans.plans.map((p) => p.id) : []} />
      <section aria-labelledby="notice-list" className="flex flex-col gap-3">
        <SectionTitle id="notice-list">Sent and drafted</SectionTitle>
        {!list.ok ? (
          <Card>
            <Empty>Couldn&apos;t load notices. Refresh to try again.</Empty>
          </Card>
        ) : list.messages.length === 0 ? (
          <Card>
            <Empty>No notices yet.</Empty>
          </Card>
        ) : (
          list.messages.map((m) => {
            const st = statusOf(m);
            return (
              <Card as="article" key={m.id} className="flex min-w-0 flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <Pill tone={m.kind === "incident" ? "bad" : "neutral"}>
                        {KIND[m.kind] ?? m.kind}
                      </Pill>
                      <Pill tone={st.tone}>{st.label}</Pill>
                    </span>
                    <h3 className="text-[17px] font-bold [overflow-wrap:anywhere]">
                      {m.subject}
                    </h3>
                  </div>
                </div>
                <p className="text-[13px] [overflow-wrap:anywhere] text-[#5E626B]">
                  To {audienceText(m.audience)} ({count(m.recipients)} now) · written by{" "}
                  {m.created_by_name ?? "a teammate"},{" "}
                  <AdminTime iso={m.created_at} mode="day" />
                </p>
                <details className="group rounded-[12px] border border-[#E6E3DD]">
                  <summary className="hk-focus flex min-h-11 cursor-pointer items-center justify-between rounded-[12px] px-4 text-sm font-bold">
                    Message
                    <span aria-hidden className="text-[#5E626B] group-open:rotate-180">
                      ▾
                    </span>
                  </summary>
                  <p className="max-h-96 overflow-y-auto px-4 pb-4 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {m.body}
                  </p>
                </details>
                <NoticeActions
                  id={m.id}
                  canSend={m.status === "draft" && !m.pending_request}
                  canCancel={m.status === "draft" || m.status === "sending"}
                />
              </Card>
            );
          })
        )}
      </section>
    </>
  );
}
