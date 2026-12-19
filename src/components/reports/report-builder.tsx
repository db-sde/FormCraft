"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Share2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { confirmDialog } from "@/components/ui/confirm";
import { cn } from "@/lib/utils";
import {
  MAX_TITLE_LENGTH,
  MAX_VIEWER_FILTERS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  type ReportAccess,
  type ReportConfig,
} from "@/domains/reports/config";
import {
  deleteReportAction,
  newReportLinkAction,
  saveReportAction,
  setReportLinkAction,
  shareReportAction,
} from "@/app/(form)/forms/[id]/(sections)/responses/reports/report-actions";

/**
 * The report builder (P2 spec 9, screen report-01): settings on the
 * right of a live preview, and the Share dialog. Saving re-renders the
 * preview from the server, so what the owner sees is what a viewer gets.
 */

export type BuilderQuestion = {
  id: string;
  label: string;
  type: string;
  kind: "chart" | "text" | "never";
  filterable: boolean;
};

type ReportProps = {
  id: string;
  title: string;
  config: ReportConfig;
  access: ReportAccess;
  hasPassword: boolean;
  emails: string[];
  expiresOn: string;
  revoked: boolean;
  link: string;
  views: number;
};

type Row = BuilderQuestion & { on: boolean; showText: boolean; hidden: string[] };

const RANGES = [
  { id: "all", label: "All time" },
  { id: "last7", label: "Last 7 days" },
  { id: "last30", label: "Last 30 days" },
  { id: "last90", label: "Last 90 days" },
  { id: "fixed", label: "Fixed dates" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

function rangeId(config: ReportConfig): RangeId {
  const r = config.dateRange;
  if (r.kind === "fixed") return "fixed";
  if (r.kind === "last")
    return r.days === 7 ? "last7" : r.days === 90 ? "last90" : "last30";
  return "all";
}

function rowsFrom(config: ReportConfig, questions: BuilderQuestion[]): Row[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const rows: Row[] = [];
  for (const entry of config.questions) {
    const q = byId.get(entry.questionId);
    if (!q || q.kind === "never") continue;
    rows.push({
      ...q,
      on: true,
      showText: entry.showText === true,
      hidden: entry.hiddenAnswerIds ?? [],
    });
  }
  const placed = new Set(rows.map((r) => r.id));
  for (const q of questions)
    if (!placed.has(q.id)) rows.push({ ...q, on: false, showText: false, hidden: [] });
  return rows;
}

const label = "text-[13px] font-semibold";
const help = "text-muted-foreground text-[12.5px]";
const field =
  "fc-focus h-10 w-full rounded-[9px] border bg-card px-3 text-[14px] disabled:opacity-60";

export function ReportBuilder({
  formId,
  report,
  questions,
  textAnswers,
  allowed,
  preview,
}: {
  formId: string;
  report: ReportProps;
  questions: BuilderQuestion[];
  /** Open-text answers, newest first, for the questions showing them. */
  textAnswers: Record<string, { id: string; text: string }[]>;
  allowed: boolean;
  preview: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(report.title);
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(report.config, questions));
  const [hideSmall, setHideSmall] = useState(report.config.hideSmallGroups);
  const [range, setRange] = useState<RangeId>(rangeId(report.config));
  const [from, setFrom] = useState(
    report.config.dateRange.kind === "fixed" ? report.config.dateRange.from : "",
  );
  const [to, setTo] = useState(
    report.config.dateRange.kind === "fixed" ? report.config.dateRange.to : "",
  );
  const [filters, setFilters] = useState<string[]>(report.config.viewerFilters);
  const [payments, setPayments] = useState(report.config.showPaymentTotal);
  const [allowPdf, setAllowPdf] = useState(report.config.allowPdf);
  const [shareOpen, setShareOpen] = useState(false);

  const shown = rows.filter((r) => r.on && r.kind !== "never").length;
  const eligible = rows.filter((r) => r.kind !== "never").length;
  const filterable = useMemo(() => rows.filter((r) => r.filterable), [rows]);

  const update = (id: string, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) =>
    setRows((list) => {
      const next = [...list];
      const target = index + by;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const config = (): ReportConfig => ({
    questions: rows
      .filter((r) => r.on && r.kind !== "never")
      .map((r) =>
        r.kind === "text"
          ? {
              questionId: r.id,
              showText: r.showText,
              ...(r.hidden.length ? { hiddenAnswerIds: r.hidden } : {}),
            }
          : { questionId: r.id },
      ),
    dateRange:
      range === "all"
        ? { kind: "all" }
        : range === "fixed"
          ? { kind: "fixed", from, to }
          : { kind: "last", days: range === "last7" ? 7 : range === "last90" ? 90 : 30 },
    viewerFilters: filters.filter((id) => rows.some((r) => r.id === id && r.on)),
    hideSmallGroups: hideSmall,
    showPaymentTotal: payments,
    allowPdf,
  });

  const save = () =>
    start(async () => {
      if (range === "fixed" && (!from || !to || from > to)) {
        toast.error("Pick a start and an end date, the end after the start.");
        return;
      }
      const result = await saveReportAction(formId, report.id, {
        title,
        config: config(),
      });
      if (!result.ok) toast.error(result.message);
      else {
        toast.success("Report saved");
        router.refresh();
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="font-heading min-w-0 flex-1 text-[20px] font-bold break-words">
          {report.title}
        </h1>
        {report.revoked && (
          <span className="bg-muted rounded-full px-2 py-0.5 text-[12px] font-semibold">
            Link off
          </span>
        )}
        <Button asChild variant="outline" size="sm">
          <a href={report.link} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" aria-hidden />
            Open as a viewer
          </a>
        </Button>
        <Button size="sm" onClick={() => setShareOpen(true)} disabled={!allowed}>
          <Share2 className="size-4" aria-hidden />
          Share
        </Button>
      </div>
      {!allowed && (
        <p role="status" className="rounded-md border px-3 py-2 text-[13.5px]">
          Reports are on Pro and up. This report&apos;s link is paused until the plan
          comes back; nothing is deleted.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* The last preview stays, dimmed, until the saved one arrives
            (bug list HF-43). */}
        <div
          aria-busy={pending}
          className={cn("order-2 transition-opacity lg:order-1", pending && "opacity-60")}
        >
          {preview}
        </div>

        <aside
          aria-label="Report settings"
          className="bg-card order-1 flex flex-col gap-5 rounded-lg border p-4 lg:sticky lg:top-4 lg:order-2"
        >
          <h2 className="font-heading text-[16px] font-bold">Report settings</h2>

          <label className="flex flex-col gap-1.5">
            <span className={label}>Title</span>
            <input
              className={field}
              value={title}
              maxLength={MAX_TITLE_LENGTH}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className={cn(label, "mb-1.5")}>
              Questions shown · {shown} of {eligible}
            </legend>
            <ul className="flex flex-col gap-1.5">
              {rows.map((row, i) => (
                <li
                  key={row.id}
                  className="flex flex-col gap-1.5 rounded-[10px] border px-2.5 py-2"
                >
                  <div className="flex items-center gap-2">
                    {row.kind === "never" ? (
                      <span className="text-muted-foreground w-10 text-[11.5px]">
                        Never
                      </span>
                    ) : (
                      <Switch
                        size="sm"
                        checked={row.on}
                        onCheckedChange={(on) => update(row.id, { on })}
                        aria-label={`Show “${row.label}”`}
                      />
                    )}
                    <span className="min-w-0 flex-1 text-[13px]">
                      <span className="line-clamp-2 break-words">{row.label}</span>
                      <span className={help}>
                        {row.kind === "never" ? `${row.type} · never shown` : row.type}
                      </span>
                    </span>
                    {row.kind !== "never" && (
                      <span className="flex">
                        <button
                          type="button"
                          className="fc-focus hover:bg-hover-wash rounded p-1 disabled:opacity-30"
                          onClick={() => move(i, -1)}
                          disabled={i === 0}
                          aria-label={`Move “${row.label}” up`}
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className="fc-focus hover:bg-hover-wash rounded p-1 disabled:opacity-30"
                          onClick={() => move(i, 1)}
                          disabled={i === rows.length - 1}
                          aria-label={`Move “${row.label}” down`}
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                      </span>
                    )}
                  </div>
                  {row.kind === "text" && row.on && (
                    <div className="flex flex-col gap-1.5 pl-1">
                      <label className="flex items-center gap-2 text-[12.5px]">
                        <Switch
                          size="sm"
                          checked={row.showText}
                          onCheckedChange={(showText) => update(row.id, { showText })}
                        />
                        Show the latest answers
                      </label>
                      {row.showText && (
                        <p className="flex items-start gap-1.5 text-[12px] text-[var(--alert-warning-fg,#8a5a00)]">
                          <TriangleAlert
                            className="mt-px size-3.5 flex-none"
                            aria-hidden
                          />
                          Check these don&apos;t hold names or contact details.
                        </p>
                      )}
                      {row.showText && (textAnswers[row.id]?.length ?? 0) > 0 && (
                        <ul className="flex max-h-56 flex-col gap-1 overflow-auto">
                          {textAnswers[row.id]!.map((a) => {
                            const hidden = row.hidden.includes(a.id);
                            return (
                              <li
                                key={a.id}
                                className="flex items-start gap-2 text-[12.5px]"
                              >
                                <span
                                  className={cn(
                                    "min-w-0 flex-1 break-words",
                                    hidden && "text-muted-foreground line-through",
                                  )}
                                >
                                  {a.text}
                                </span>
                                <button
                                  type="button"
                                  className="fc-focus text-[12px] underline"
                                  onClick={() =>
                                    update(row.id, {
                                      hidden: hidden
                                        ? row.hidden.filter((h) => h !== a.id)
                                        : [...row.hidden, a.id],
                                    })
                                  }
                                >
                                  {hidden ? "Show" : "Hide"}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {row.showText && !textAnswers[row.id] && (
                        <p className={help}>Save to pick which answers show.</p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>

          <label className="flex items-start justify-between gap-3">
            <span className="flex flex-col">
              <span className={label}>Hide small groups</span>
              <span className={help}>
                Counts of 1 or 2 show as “Fewer than 3”, so no one&apos;s answer can be
                worked out.
              </span>
            </span>
            <Switch checked={hideSmall} onCheckedChange={setHideSmall} />
          </label>

          <div className="flex flex-col gap-1.5">
            <label className={label} htmlFor="report-range">
              Date range
            </label>
            <select
              id="report-range"
              className={field}
              value={range}
              onChange={(e) => setRange(e.target.value as RangeId)}
            >
              {RANGES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            {range === "fixed" && (
              <div className="flex gap-2">
                <input
                  type="date"
                  aria-label="From"
                  className={field}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
                <input
                  type="date"
                  aria-label="To"
                  className={field}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className={cn(label, "mb-1")}>Viewer filters</legend>
            <p className={help}>
              Up to {MAX_VIEWER_FILTERS} single-choice questions viewers can filter by.
            </p>
            {filterable.length === 0 && <p className={help}>This form has none.</p>}
            {filterable.map((q) => {
              const checked = filters.includes(q.id);
              return (
                <label key={q.id} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={checked}
                    disabled={!checked && filters.length >= MAX_VIEWER_FILTERS}
                    onChange={(e) =>
                      setFilters((list) =>
                        e.target.checked
                          ? [...list, q.id]
                          : list.filter((f) => f !== q.id),
                      )
                    }
                  />
                  <span className="min-w-0 break-words">{q.label}</span>
                </label>
              );
            })}
          </fieldset>

          <label className="flex items-center justify-between gap-3">
            <span className={label}>Show payment total</span>
            <Switch checked={payments} onCheckedChange={setPayments} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className={label}>Allow PDF download</span>
            <Switch checked={allowPdf} onCheckedChange={setAllowPdf} />
          </label>

          <Button onClick={save} disabled={pending || !allowed}>
            Save changes
          </Button>
          <button
            type="button"
            className="fc-focus text-muted-foreground self-start text-[13px] underline"
            onClick={async () => {
              if (
                !(await confirmDialog({
                  title: "Delete this report?",
                  description:
                    "Its link stops working. The form's responses aren't touched.",
                  destructive: true,
                }))
              )
                return;
              start(async () => {
                const result = await deleteReportAction(formId, report.id);
                if (!result.ok) toast.error(result.message);
                else router.push(`/forms/${formId}/responses/reports`);
              });
            }}
          >
            Delete report
          </button>
        </aside>
      </div>

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        formId={formId}
        report={report}
        onChanged={() => router.refresh()}
      />
    </div>
  );
}

function ShareDialog({
  open,
  onOpenChange,
  formId,
  report,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formId: string;
  report: ReportProps;
  onChanged: () => void;
}) {
  const [pending, start] = useTransition();
  const [access, setAccess] = useState<ReportAccess>(report.access);
  const [password, setPassword] = useState("");
  const [emails, setEmails] = useState(report.emails.join("\n"));
  const [expiresOn, setExpiresOn] = useState(report.expiresOn);

  const run = (
    task: () => Promise<{ ok: boolean; message?: string }>,
    done: string,
    close = false,
  ) =>
    start(async () => {
      const result = await task();
      if (!result.ok) toast.error(result.message ?? "Something went wrong.");
      else {
        toast.success(done);
        setPassword("");
        if (close) onOpenChange(false);
        onChanged();
      }
    });

  const options: { id: ReportAccess; title: string; body: string }[] = [
    { id: "link", title: "Anyone with the link", body: "No sign-in." },
    {
      id: "password",
      title: "Password",
      body: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`,
    },
    { id: "emails", title: "Emails on a list", body: "They get a one-time code." },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Share this report</DialogTitle>
          <DialogDescription>
            Viewers see charts and counts. They never see names, emails or phone numbers.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className={label}>Report link</span>
            <div className="flex gap-2">
              <input
                readOnly
                value={report.link}
                aria-label="Report link"
                className={cn(
                  field,
                  "font-mono text-[12.5px]",
                  report.revoked && "line-through",
                )}
              />
              <Button
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(report.link);
                  toast.success("Link copied");
                }}
              >
                <Copy className="size-4" aria-hidden />
                Copy
              </Button>
            </div>
            {report.revoked && (
              <p className={help}>
                The link is off: it shows “This report is no longer shared”.
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className={cn(label, "mb-1.5")}>Who can open it</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {options.map((o) => (
                <label
                  key={o.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-[12px] border p-2.5 text-[13px]",
                    access === o.id && "border-primary border-2",
                  )}
                >
                  <input
                    type="radio"
                    name="report-access"
                    className="mt-0.5"
                    checked={access === o.id}
                    onChange={() => setAccess(o.id)}
                  />
                  <span>
                    <b className="block">{o.title}</b>
                    <span className={help}>{o.body}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {access === "password" && (
            <label className="flex flex-col gap-1.5">
              <span className={label}>Password</span>
              <input
                type="password"
                autoComplete="new-password"
                className={field}
                maxLength={PASSWORD_MAX}
                value={password}
                placeholder={
                  report.hasPassword ? "Leave empty to keep the current one" : ""
                }
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {access === "emails" && (
            <label className="flex flex-col gap-1.5">
              <span className={label}>Emails</span>
              <textarea
                className={cn(field, "h-28 py-2")}
                value={emails}
                placeholder={"one@example.com\ntwo@example.com"}
                onChange={(e) => setEmails(e.target.value)}
              />
              <span className={help}>One per line. Up to 200.</span>
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className={label}>Ends on</span>
            <input
              type="date"
              className={field}
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
            />
            <span className={help}>
              Leave empty to keep it open. After it: “This report has ended”.
            </span>
          </label>

          <p className="text-[13px]">
            <b>{report.views}</b>{" "}
            <span className="text-muted-foreground">
              {report.views === 1 ? "view" : "views"} in the last 7 days
            </span>
          </p>
        </div>
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(
                  () => setReportLinkAction(formId, report.id, report.revoked),
                  report.revoked ? "Link turned on" : "Link turned off",
                )
              }
            >
              {report.revoked ? "Turn on link" : "Turn off link"}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={async () => {
                if (
                  !(await confirmDialog({
                    title: "Make a new link?",
                    description: "The current link stops working at once.",
                    confirmLabel: "New link",
                  }))
                )
                  return;
                run(() => newReportLinkAction(formId, report.id), "New link made");
              }}
            >
              New link
            </Button>
          </div>
          <Button
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  shareReportAction(formId, report.id, {
                    access,
                    password,
                    emails,
                    expiresOn,
                  }),
                "Sharing saved",
                true,
              )
            }
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
