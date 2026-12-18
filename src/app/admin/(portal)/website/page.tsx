import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { count, type Tone } from "@/lib/admin/format";
import { AdminTime } from "@/components/admin/admin-time";
import { Card, Empty, PageHead, Pill, ViewTabs } from "@/components/admin/ui";
import { HandleButton } from "./handle-button";

export const metadata: Metadata = { title: "Website inbox" };

type Kind = "newsletter" | "contact" | "support" | "report_abuse" | "feature_request";

type Item = {
  id: string;
  kind: Kind;
  email: string | null;
  fields: Record<string, string>;
  emailed_at: string | null;
  handled_at: string | null;
  handled_by_name: string | null;
  created_at: string;
};

type Inbox = {
  counts: Partial<Record<Kind, { all: number; open: number }>>;
  items: Item[];
};

const KIND: Record<Kind, { label: string; tone: Tone }> = {
  support: { label: "Support", tone: "info" },
  contact: { label: "Contact", tone: "neutral" },
  report_abuse: { label: "Abuse report", tone: "bad" },
  feature_request: { label: "Suggestion", tone: "brand" },
  newsletter: { label: "Newsletter", tone: "good" },
};

const FIELD: Record<string, string> = {
  topic: "Topic",
  message: "Message",
  form_url: "Form",
  reason: "Reason",
  details: "Details",
  idea: "Idea",
  why: "Why",
};

const VIEWS = [
  "open",
  "all",
  "support",
  "contact",
  "report_abuse",
  "feature_request",
  "newsletter",
];

/**
 * Messages from the marketing website's forms (owner, 18 Dec 2026):
 * support, contact, abuse reports and suggestions are also emailed to
 * the team (SITE_FORMS_EMAIL); newsletter sign-ups are only kept here.
 */
export default async function WebsiteInboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff("ops.read");
  const raw = (await searchParams).view;
  const view = typeof raw === "string" && VIEWS.includes(raw) ? raw : "open";
  const kind = view === "open" || view === "all" ? null : view;
  const inbox = await adminCall<Inbox>("admin_site_submissions", {
    p_kind: kind,
    p_open_only: view === "open",
  });
  const counts = inbox.ok ? inbox.counts : {};
  const openMessages = (Object.keys(KIND) as Kind[])
    .filter((k) => k !== "newsletter")
    .reduce((n, k) => n + (counts[k]?.open ?? 0), 0);

  return (
    <>
      <PageHead
        crumbs={[{ label: "Overview" }, { label: "Website inbox" }]}
        title="Website inbox"
        subtitle="What people sent from the website's forms. Messages are also emailed to the team; reply from there, then mark them handled here."
      />
      <ViewTabs
        label="Show"
        items={[
          {
            href: "/admin/website",
            label: "Open",
            count: openMessages,
            on: view === "open",
          },
          { href: "/admin/website?view=all", label: "All messages", on: view === "all" },
          ...(Object.keys(KIND) as Kind[]).map((k) => ({
            href: `/admin/website?view=${k}`,
            label: KIND[k].label,
            count: counts[k]?.all ?? 0,
            on: view === k,
          })),
        ]}
      />
      {!inbox.ok ? (
        <Card>
          <Empty>Couldn&apos;t load the inbox. Refresh to try again.</Empty>
        </Card>
      ) : inbox.items.length === 0 ? (
        <Card>
          <Empty>{view === "open" ? "Nothing waiting." : "Nothing here yet."}</Empty>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {inbox.items.map((item) => (
            <li key={item.id}>
              <Card as="article" className="flex min-w-0 flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={KIND[item.kind].tone}>{KIND[item.kind].label}</Pill>
                      {item.handled_at ? (
                        <Pill tone="neutral">
                          Handled
                          {item.handled_by_name ? ` by ${item.handled_by_name}` : ""}
                        </Pill>
                      ) : item.kind !== "newsletter" && !item.emailed_at ? (
                        <Pill
                          tone="warn"
                          title="Only in this inbox: the email to the team didn't go out."
                        >
                          Not emailed
                        </Pill>
                      ) : null}
                    </div>
                    <p className="text-sm font-bold break-all text-[#17181C]">
                      {item.email ? (
                        <a className="underline" href={`mailto:${item.email}`}>
                          {item.email}
                        </a>
                      ) : (
                        "No email given"
                      )}
                    </p>
                    <p className="text-xs text-[#5E626B]">
                      <AdminTime iso={item.created_at} />
                    </p>
                  </div>
                  {item.kind !== "newsletter" && (
                    <HandleButton id={item.id} handled={Boolean(item.handled_at)} />
                  )}
                </div>
                {Object.keys(item.fields).length > 0 && (
                  <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[110px_1fr]">
                    {Object.entries(item.fields).map(([key, value]) => (
                      <div key={key} className="contents">
                        <dt className="font-bold text-[#5E626B]">{FIELD[key] ?? key}</dt>
                        <dd className="min-w-0 break-words whitespace-pre-wrap text-[#17181C]">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {inbox.ok && view === "newsletter" && (
        <p className="text-sm text-[#5E626B]">
          {count(counts.newsletter?.all ?? 0)} people signed up for product updates.
        </p>
      )}
    </>
  );
}
