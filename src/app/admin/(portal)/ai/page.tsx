import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { count, plural } from "@/lib/admin/format";
import { BarChart } from "@/components/admin/bar-chart";
import {
  Card,
  Empty,
  PageHead,
  Pill,
  SectionTitle,
  StatTile,
  num,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { AiChangeForm, PauseAi } from "./ai-forms";
import { cn } from "cn";
import { FEATURE_LABEL } from "./labels";

export const metadata: Metadata = { title: "AI" };

type Setting = {
  feature: string;
  enabled: boolean;
  model: string | null;
  max_tokens: number | null;
  daily_ceiling_usd: number | null;
  updated_at: string;
};

type Overview = {
  today: string;
  settings: Setting[];
  prices: {
    model: string;
    input: number;
    output: number;
    cache_read: number;
    cache_write: number;
  }[];
  spent_today_micros: number;
  by_day: { day: string; cost_micros: number; calls: number }[];
  by_feature: {
    feature: string;
    calls: number;
    cost_micros: number;
    refusals: number;
    errors: number;
    truncated: number;
    avg_latency_ms: number | null;
  }[];
  by_model: { model: string; calls: number; cost_micros: number }[];
  top_workspaces: { id: string; name: string; calls: number; cost_micros: number }[];
};

/** Models a setting may choose (the database refuses any other). */
const SELECTABLE = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

/** Dollars from micro-dollars; tiny amounts keep two significant digits. */
function usd(micros: number) {
  const n = Number(micros) / 1_000_000;
  if (n === 0) return "$0.00";
  return n < 0.01 ? `$${n.toPrecision(2)}` : `$${n.toFixed(2)}`;
}

/** AI (admin handoff §6 AI): settings, spend against the daily cap, and
 * cost by feature, model and workspace. Changes need someone else's
 * approval; pausing is in the danger zone, behind a dialog. */
export default async function AiPage() {
  const { staff } = await requireStaff("ops.read");
  const overview = await adminCall<Overview>("admin_ai_overview");
  if (!overview.ok)
    return (
      <>
        <PageHead title="AI" />
        <Card>
          <Empty>Couldn&apos;t load AI. Refresh to try again.</Empty>
        </Card>
      </>
    );
  const platform = overview.settings.find((s) => s.feature === "*")!;
  const features = overview.settings.filter((s) => s.feature !== "*");
  const ceilingMicros = Number(platform.daily_ceiling_usd ?? 0) * 1_000_000;
  const spent = Number(overview.spent_today_micros);
  const canChange = staff.permissions.includes("ai.settings");
  const month = overview.by_day.reduce((n, d) => n + Number(d.cost_micros), 0);
  const capped = ceilingMicros > 0 && spent >= ceilingMicros;
  return (
    <>
      <PageHead
        crumbs={[{ label: "Platform" }, { label: "AI" }]}
        title="AI"
        subtitle="Settings, spend and use. Days are in UTC."
      />
      <section
        aria-label="AI at a glance"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <StatTile
          label="AI for customers"
          value={platform.enabled ? "On" : "Paused"}
          sub={
            platform.enabled
              ? "Every feature follows its own setting"
              : "Turning it on needs an approved request"
          }
          subTone={platform.enabled ? "muted" : "bad"}
        />
        <StatTile
          label="Default model"
          value={<span className="text-lg">{platform.model}</span>}
        />
        <StatTile
          label="Spent today"
          value={usd(spent)}
          sub={
            platform.daily_ceiling_usd
              ? `Cap is ${usd(ceilingMicros)} a day`
              : "No daily cap"
          }
          subTone={capped ? "bad" : "muted"}
        />
        <StatTile
          label="Last 30 days"
          value={usd(month)}
          sub={`${count(overview.by_day.reduce((n, d) => n + Number(d.calls), 0))} calls`}
        />
      </section>
      {capped && (
        <div
          role="alert"
          className="rounded-[12px] border border-[#B42318] bg-[#FEF5F3] px-[18px] py-3.5 text-sm font-bold text-[#8F1B12]"
        >
          Today&apos;s cap is reached: AI is paused for every customer until midnight UTC,
          or until the cap is raised.
        </div>
      )}
      <Card as="figure" className="flex flex-col gap-3 p-5">
        <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
          <b>Spend per day</b>
          <span className="text-[13px] text-[#5E626B]">{usd(month)} in 30 days</span>
        </figcaption>
        <BarChart
          data={overview.by_day.map((d) => ({
            day: d.day,
            value: Number(d.cost_micros) / 1_000_000,
          }))}
          label={`AI spend per day: ${usd(month)} in 30 days`}
          format={(n) => usd(n * 1_000_000)}
        />
      </Card>
      <Card as="section" aria-labelledby="ai-features" className="overflow-hidden">
        <SectionTitle id="ai-features" className="px-5 pt-5 pb-2">
          Features, last 30 days
        </SectionTitle>
        <div className="overflow-x-auto">
          <table className={cn("w-full min-w-[860px] border-collapse", stack.table)}>
            <thead className={stack.head}>
              <tr>
                <th className={th}>Feature</th>
                <th className={th}>State</th>
                <th className={th}>Model</th>
                <th className={cn(th, num)}>Longest reply</th>
                <th className={cn(th, num)}>Calls</th>
                <th className={cn(th, num)}>Cost</th>
                <th className={cn(th, num)}>Refused, failed, cut off</th>
                <th className={cn(th, num)}>Average time</th>
              </tr>
            </thead>
            <tbody className={stack.body}>
              {features.map((s) => {
                const use = overview.by_feature.find((f) => f.feature === s.feature);
                const line = cn(
                  td,
                  num,
                  stack.cell,
                  stack.full,
                  "max-[820px]:text-left max-[820px]:text-[13px]",
                );
                return (
                  <tr key={s.feature} className={stack.row}>
                    <th
                      scope="row"
                      className={cn(td, stack.cell, "text-left font-medium")}
                    >
                      {FEATURE_LABEL[s.feature] ?? s.feature}
                    </th>
                    <td className={cn(td, stack.cell)}>
                      <Pill tone={s.enabled ? "good" : "bad"}>
                        {s.enabled ? "On" : "Off"}
                      </Pill>
                    </td>
                    <td
                      className={cn(
                        td,
                        stack.cell,
                        stack.full,
                        "text-[#3D4048] max-[820px]:text-[13px]",
                      )}
                    >
                      <span className={stack.label}>Model </span>
                      {s.model ?? `Default (${platform.model})`}
                    </td>
                    <td className={line}>
                      <span className={stack.label}>Longest reply </span>
                      {s.max_tokens === null ? "No cap" : `${count(s.max_tokens)} tokens`}
                    </td>
                    <td className={line}>
                      <span className={stack.label}>Calls </span>
                      {count(use?.calls ?? 0)}
                    </td>
                    <td className={line}>
                      <span className={stack.label}>Cost </span>
                      {usd(use?.cost_micros ?? 0)}
                    </td>
                    <td className={line}>
                      <span className={stack.label}>Refused, failed, cut off </span>
                      {use
                        ? `${count(use.refusals)}, ${count(use.errors)}, ${count(use.truncated)}`
                        : "None"}
                    </td>
                    <td className={line}>
                      <span className={stack.label}>Average time </span>
                      {use?.avg_latency_ms
                        ? `${(Number(use.avg_latency_ms) / 1000).toFixed(1)} s`
                        : "None yet"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <section className="grid gap-4 lg:grid-cols-2">
        <Card as="section" aria-labelledby="ai-top" className="flex flex-col gap-2 p-5">
          <SectionTitle id="ai-top" className="text-base">
            Top workspaces by cost, 30 days
          </SectionTitle>
          {overview.top_workspaces.length === 0 ? (
            <p className="text-sm text-[#5E626B]">No AI use yet.</p>
          ) : (
            <ul className="flex flex-col text-sm">
              {overview.top_workspaces.map((w) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-3 border-b border-[#E6E3DD] py-2 last:border-b-0"
                >
                  <Link
                    className="hk-focus rounded-xs font-medium underline"
                    href={`/admin/customers/${w.id}`}
                  >
                    {w.name}
                  </Link>
                  <span className="tabular-nums">
                    <b>{usd(w.cost_micros)}</b>{" "}
                    <span className="text-[#5E626B]">({plural(w.calls, "call")})</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          as="section"
          aria-labelledby="ai-models"
          className="flex flex-col gap-2 p-5"
        >
          <SectionTitle id="ai-models" className="text-base">
            By model, 30 days
          </SectionTitle>
          <ul className="flex flex-col text-sm">
            {overview.by_model.map((m) => (
              <li
                key={m.model}
                className="flex items-center justify-between gap-3 border-b border-[#E6E3DD] py-2 last:border-b-0"
              >
                <span>{m.model}</span>
                <span className="tabular-nums">
                  <b>{usd(m.cost_micros)}</b>{" "}
                  <span className="text-[#5E626B]">({plural(m.calls, "call")})</span>
                </span>
              </li>
            ))}
          </ul>
          <details className="mt-2 text-sm">
            <summary className="hk-focus inline-flex min-h-11 cursor-pointer items-center rounded-xs font-bold">
              Prices (US dollars per million tokens)
            </summary>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>Model</th>
                    <th className={cn(th, num)}>In</th>
                    <th className={cn(th, num)}>Out</th>
                    <th className={cn(th, num)}>Cache read</th>
                    <th className={cn(th, num)}>Cache write</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.prices.map((p) => (
                    <tr key={p.model}>
                      <td className={td}>{p.model}</td>
                      <td className={cn(td, num)}>{Number(p.input)}</td>
                      <td className={cn(td, num)}>{Number(p.output)}</td>
                      <td className={cn(td, num)}>{Number(p.cache_read)}</td>
                      <td className={cn(td, num)}>{Number(p.cache_write)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      </section>
      {canChange && <AiChangeForm models={SELECTABLE} settings={overview.settings} />}
      {canChange && platform.enabled && <PauseAi />}
    </>
  );
}
