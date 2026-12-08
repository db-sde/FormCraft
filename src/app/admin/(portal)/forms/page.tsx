import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { count, formState, plural } from "@/lib/admin/format";
import { AdminTime } from "@/components/admin/admin-time";
import { FilterForm } from "@/components/admin/filter-form";
import { PauseForm } from "./pause-form";
import {
  Card,
  Empty,
  PageHead,
  Pagination,
  Pill,
  ViewTabs,
  buttonClass,
  inputClass,
  num,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Forms" };

type Row = {
  id: string;
  title: string;
  slug: string;
  state: string;
  responses: number;
  last_response_at: string | null;
  created_at: string;
  workspace_id: string;
  workspace_name: string;
};

type Counts = {
  all: number;
  live: number;
  draft: number;
  closed: number;
  paused: number;
  test: number;
};

type Detail = {
  form: {
    id: string;
    title: string;
    slug: string;
    created_at: string;
    closes_at: string | null;
    state: string;
    published: boolean;
    paused_at: string | null;
    pause_message: string | null;
    questions: number | null;
    file_questions: number | null;
  };
  workspace: { id: string; name: string; status: string };
  responses: number;
  responses_7d: number;
  spam_7d: number;
  destinations: {
    webhooks: Record<string, number>;
    sheets: boolean;
    confirmation_email: boolean;
  };
};

const PAGE = 25;
const STATES = [
  { id: "", label: "All" },
  { id: "live", label: "Live" },
  { id: "draft", label: "Draft" },
  { id: "closed", label: "Closed" },
  { id: "paused", label: "Paused by staff" },
] as const;
const COLUMNS = [
  { id: "title", label: "Form" },
  { id: "workspace", label: "Workspace" },
  { id: "state", label: "State" },
  { id: "responses", label: "Responses", numeric: true },
  { id: "last_response", label: "Last response" },
] as const;
const DESTINATION: Record<string, string> = {
  webhook: "Webhook",
  n8n: "n8n",
  slack: "Slack",
  airtable: "Airtable",
  hubspot: "HubSpot",
  notion: "Notion",
};
const UUID = /^[0-9a-f-]{36}$/i;

type Search = {
  q?: string;
  state?: string;
  test?: string | string[];
  sort?: string;
  dir?: string;
  page?: string;
  open?: string;
};
type Current = Omit<Search, "test"> & { test?: string };

function href(base: Current, change: Partial<Current>): string {
  const params = new URLSearchParams();
  const all = { ...base, ...change };
  for (const [k, v] of Object.entries(all)) {
    if (!v) continue;
    if (k === "sort" && v === "responses") continue;
    if (k === "dir" && v === "desc") continue;
    if (k === "page" && v === "1") continue;
    if (k === "test" && v !== "show") continue;
    params.set(k, v);
  }
  const q = params.toString();
  return q ? `/admin/forms?${q}` : "/admin/forms";
}

/** Every form on the platform (admin handoff §5.4), without questions or
 * answers. Test and QA forms are hidden by default; a row opens a side
 * panel without leaving the list. */
export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const { staff } = await requireStaff("customers.read");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 120);
  const state = STATES.some((s) => s.id === sp.state) ? sp.state! : "";
  // The checkbox posts "hide" after a hidden "show", so the last value wins.
  const testParam = Array.isArray(sp.test) ? sp.test[sp.test.length - 1] : sp.test;
  const showTest = testParam === "show";
  const sort = COLUMNS.some((c) => c.id === sp.sort) ? sp.sort! : "responses";
  const desc = sp.dir !== "asc";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const open = sp.open && UUID.test(sp.open) ? sp.open : null;
  const current: Current = {
    q: q || undefined,
    state: state || undefined,
    test: showTest ? "show" : undefined,
    sort,
    dir: desc ? "desc" : "asc",
    page: String(page),
  };

  const [result, detail] = await Promise.all([
    adminCall<{ forms: Row[]; total: number; counts: Counts }>("admin_list_forms", {
      p_query: q || null,
      p_state: state || null,
      p_hide_test: !showTest,
      p_sort: sort,
      p_desc: desc,
      p_limit: PAGE,
      p_offset: (page - 1) * PAGE,
    }),
    open ? adminCall<Detail>("admin_form_detail", { p_form_id: open }) : null,
  ]);
  const rows = result.ok ? result.forms : [];
  const total = result.ok ? result.total : 0;
  const counts = result.ok
    ? result.counts
    : { all: 0, live: 0, draft: 0, closed: 0, paused: 0, test: 0 };
  const from = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const to = Math.min(total, page * PAGE);

  return (
    <>
      <PageHead
        title="Forms"
        subtitle={`${count(counts.all)} ${counts.all === 1 ? "form" : "forms"} across all workspaces${
          showTest ? ", test and QA forms included" : " · test and QA forms hidden"
        }`}
      />

      <div
        className={cn(
          "grid items-start gap-5",
          open && "xl:grid-cols-[minmax(0,1fr)_340px]",
        )}
      >
        <Card className="min-w-0 overflow-hidden">
          <FilterForm
            action="/admin/forms"
            label="Filter forms"
            className="flex flex-col gap-3 border-b border-[#E6E3DD] p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="forms-q">
                Search forms by title, link or workspace
              </label>
              <input
                id="forms-q"
                name="q"
                type="search"
                defaultValue={q}
                maxLength={120}
                placeholder="Form title, link or workspace"
                className={`${inputClass} min-w-[220px] flex-1`}
              />
              {state && <input type="hidden" name="state" value={state} />}
              {sort !== "responses" && <input type="hidden" name="sort" value={sort} />}
              {!desc && <input type="hidden" name="dir" value="asc" />}
              <input type="hidden" name="test" value="show" />
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="test"
                  value="hide"
                  defaultChecked={!showTest}
                  className="size-4 accent-[#17181C]"
                />
                Hide test and QA forms ({count(counts.test)})
              </label>
            </div>
          </FilterForm>
          <div className="border-b border-[#E6E3DD] px-4 py-3">
            <ViewTabs
              label="Form state"
              items={STATES.map((s) => ({
                href: href(current, {
                  state: s.id || undefined,
                  page: "1",
                  open: undefined,
                }),
                label: s.label,
                count: counts[(s.id || "all") as keyof Counts],
                on: state === s.id,
              }))}
            />
          </div>

          {!result.ok ? (
            <Empty>Couldn&apos;t load forms. Refresh to try again.</Empty>
          ) : rows.length === 0 ? (
            <Empty>
              {q
                ? `No form matches “${q}”. Try part of the title or the workspace name.`
                : "No form fits these filters."}
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className={cn("w-full min-w-[720px] border-collapse", stack.table)}>
                {/* On a phone the column heads stay as a row of sort links. */}
                <thead className="max-[820px]:block max-[820px]:border-b max-[820px]:border-[#17181C]">
                  <tr className="max-[820px]:flex max-[820px]:flex-wrap max-[820px]:gap-x-4 max-[820px]:gap-y-1 max-[820px]:px-4 max-[820px]:py-2">
                    {COLUMNS.map((c) => {
                      const on = sort === c.id;
                      return (
                        <th
                          key={c.id}
                          className={cn(th, "numeric" in c && num, stack.cell)}
                          aria-sort={on ? (desc ? "descending" : "ascending") : undefined}
                        >
                          <Link
                            href={href(current, {
                              sort: c.id,
                              dir: on
                                ? desc
                                  ? "asc"
                                  : "desc"
                                : c.id === "responses" || c.id === "last_response"
                                  ? "desc"
                                  : "asc",
                              page: "1",
                            })}
                            className="hk-focus rounded-xs hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                          >
                            {c.label}
                            {on && <span aria-hidden>{desc ? " ↓" : " ↑"}</span>}
                          </Link>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className={stack.body}>
                  {rows.map((f) => {
                    const s = formState(f.state);
                    const selected = f.id === open;
                    return (
                      <tr
                        key={f.id}
                        className={cn(
                          "relative",
                          stack.row,
                          selected ? "bg-[#F4F2EE]" : "hover:bg-[#FBFAF8]",
                        )}
                      >
                        <td className={cn(td, stack.cell)}>
                          <Link
                            href={href(current, { open: selected ? undefined : f.id })}
                            scroll={false}
                            aria-current={selected ? "true" : undefined}
                            className="hk-focus rounded-xs font-bold [overflow-wrap:anywhere] underline after:absolute after:inset-0"
                          >
                            {f.title || "Untitled form"}
                          </Link>
                        </td>
                        <td
                          className={cn(
                            td,
                            stack.cell,
                            stack.full,
                            "[overflow-wrap:anywhere] max-[820px]:order-3 max-[820px]:text-[13px]",
                          )}
                        >
                          {f.workspace_name}
                        </td>
                        <td className={cn(td, stack.cell, "max-[820px]:order-2")}>
                          <Pill tone={s.tone}>{s.label}</Pill>
                        </td>
                        <td
                          className={cn(
                            td,
                            num,
                            stack.cell,
                            stack.full,
                            "max-[820px]:order-4",
                            "max-[820px]:text-left max-[820px]:text-[13px]",
                          )}
                        >
                          {count(f.responses)}
                          <span className={stack.label}>
                            {f.responses === 1 ? " response" : " responses"}
                          </span>
                        </td>
                        <td
                          className={cn(
                            td,
                            stack.cell,
                            stack.full,
                            "text-[#3D4048] max-[820px]:order-5 max-[820px]:text-[13px]",
                          )}
                        >
                          <span className={stack.label}>Last response </span>
                          {f.last_response_at ? (
                            <AdminTime iso={f.last_response_at} />
                          ) : (
                            "None yet"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            from={from}
            to={to}
            total={total}
            noun="forms"
            prevHref={
              page > 1 ? href(current, { page: String(page - 1), open: undefined }) : null
            }
            nextHref={
              to < total
                ? href(current, { page: String(page + 1), open: undefined })
                : null
            }
          />
        </Card>

        {open && (
          <FormPanel
            detail={detail}
            closeHref={href(current, { open: undefined })}
            canPause={staff.permissions.includes("customers.status")}
          />
        )}
      </div>
      {!open && rows.length > 0 && (
        <p className="text-[13px] text-[#5E626B]">
          Click any row to see it here without leaving the list.
        </p>
      )}
    </>
  );
}

function FormPanel({
  detail,
  closeHref,
  canPause,
}: {
  detail: Awaited<ReturnType<typeof adminCall<Detail>>> | null;
  closeHref: string;
  canPause: boolean;
}) {
  if (!detail || !detail.ok)
    return (
      <Card
        as="aside"
        aria-label="Form details"
        className="flex flex-col gap-3 p-5 text-sm"
      >
        <p>That form couldn&apos;t be found. It may have been deleted.</p>
        <Link href={closeHref} scroll={false} className={buttonClass()}>
          Close
        </Link>
      </Card>
    );
  const { form, workspace, destinations } = detail;
  const s = formState(form.state);
  const sendsTo = [
    ...Object.entries(destinations.webhooks).map(
      ([kind, n]) => `${DESTINATION[kind] ?? kind}${n > 1 ? ` (${n})` : ""}`,
    ),
    destinations.sheets ? "Google Sheets" : null,
    destinations.confirmation_email ? "confirmation email" : null,
  ].filter(Boolean) as string[];
  const facts: [string, React.ReactNode][] = [
    [
      "Public link",
      <span key="l" className="font-mono text-[13px] [overflow-wrap:anywhere]">
        /f/{form.slug}
      </span>,
    ],
    ["Responses", `${count(detail.responses)} (${count(detail.responses_7d)} this week)`],
    [
      "Questions",
      form.questions === null
        ? "Not published yet"
        : `${count(form.questions)}${form.file_questions ? `, with ${plural(form.file_questions, "file upload")}` : ""}`,
    ],
    ["Sends to", sendsTo.length ? sendsTo.join(", ") : "Nowhere else"],
    ["Marked as spam", `${count(detail.spam_7d)} this week`],
  ];
  if (form.paused_at)
    facts.push([
      "Paused",
      <span key="p">
        <AdminTime iso={form.paused_at} mode="day" />
        {form.pause_message ? (
          <span className="block text-[13px] text-[#5E626B]">
            Owners see: {form.pause_message}
          </span>
        ) : null}
      </span>,
    ]);
  if (form.closes_at)
    facts.push([
      form.state === "closed" ? "Closed" : "Closes",
      <AdminTime key="c" iso={form.closes_at} mode="date" />,
    ]);
  return (
    <Card
      as="aside"
      aria-labelledby="form-panel-title"
      className="flex flex-col gap-4 p-5 xl:sticky xl:top-24"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="form-panel-title"
            className="text-lg font-bold [overflow-wrap:anywhere]"
          >
            {form.title || "Untitled form"}
          </h2>
          <span className="text-[13px] text-[#5E626B]">
            {workspace.name} · created <AdminTime iso={form.created_at} mode="date" />
          </span>
        </div>
        <Link
          href={closeHref}
          scroll={false}
          aria-label="Close form details"
          className="hk-focus grid size-11 shrink-0 place-items-center rounded-full text-xl text-[#3D4048] hover:bg-[#F4F2EE]"
        >
          <span aria-hidden>×</span>
        </Link>
      </div>
      <Pill tone={s.tone} className="self-start">
        {s.label}
      </Pill>
      <dl className="flex flex-col">
        {facts.map(([k, v]) => (
          <div
            key={k}
            className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-[#E6E3DD] py-2.5 text-sm last:border-b-0"
          >
            <dt className="text-[#5E626B]">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2.5">
        {form.published && (
          // The live version inside the portal: nothing is saved, and it
          // never counts as a view, a start or a response.
          <Link href={`/admin/forms/${form.id}/preview`} className={buttonClass()}>
            Preview public form
          </Link>
        )}
        <Link href={`/admin/customers/${workspace.id}`} className={buttonClass()}>
          Go to workspace
        </Link>
        {canPause && (
          <PauseForm
            formId={form.id}
            title={form.title}
            paused={form.paused_at !== null}
            responses7d={detail.responses_7d}
          />
        )}
      </div>
    </Card>
  );
}
