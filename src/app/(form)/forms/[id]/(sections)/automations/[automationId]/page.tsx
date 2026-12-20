import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan, minimumPlan } from "@/domains/billing/entitlements";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  Definition,
  Trigger,
  definitionProblems,
} from "@/domains/automations/definition";
import { countSteps } from "@/domains/automations/tree";
import {
  checkContext,
  runDetail,
  runLog,
  DEFAULT_TRIGGER,
} from "@/domains/automations/manage";
import { respondentLabel } from "@/domains/approvals/engine";
import { loadResponseContext } from "@/domains/responses/context";
import { AutomationBuilder } from "@/components/automations/automation-builder";
import { RunLogView } from "@/components/automations/run-log";

/** One automation: the builder (auto-01) and its run log (auto-02). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Automation` };
}

export default async function AutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; automationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: formId, automationId } = await params;
  const query = await searchParams;
  const one = (k: string) => (typeof query[k] === "string" ? (query[k] as string) : null);
  const { supabase, workspace, form } = await loadFormForPage(formId);
  // "New automation" (HF-111): a draft, saved only on its first Save.
  const isNew = automationId === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(automationId)) notFound();
  // The member's own client first: the automation must be their workspace's.
  const { data: found } = isNew
    ? { data: null }
    : await supabase
        .from("automations")
        .select("*")
        .eq("id", automationId)
        .eq("form_id", formId)
        .eq("workspace_id", workspace.id)
        .maybeSingle();
  if (!isNew && !found) notFound();
  const { count: existing } = isNew
    ? await supabase
        .from("automations")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
    : { count: 0 };
  const automation = found ?? {
    id: "new",
    name: `Automation ${(existing ?? 0) + 1}`,
    enabled: false,
    paused_reason: null,
    version: 1,
    trigger: DEFAULT_TRIGGER,
    definition: { condition: null, steps: [] },
  };
  const admin = createAdminClient();
  const [{ entitlements }, { data: draft }] = await Promise.all([
    getWorkspacePlan(supabase, workspace.id),
    supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
  ]);
  if (!draft) notFound();
  const schema = parseFormSchema(draft.schema);
  const trigger = Trigger.safeParse(automation.trigger);
  const def = Definition.safeParse(automation.definition);
  const definition = def.success ? def.data : { condition: null, steps: [] };
  const triggerValue = trigger.success ? trigger.data : DEFAULT_TRIGGER;
  const check = await checkContext(admin, {
    formId,
    workspaceId: workspace.id,
    schema,
    entitlements,
  });
  const problems = definitionProblems(triggerValue, definition, check);
  const tab = one("tab") === "log" ? "log" : "builder";
  const status = one("status");
  const days = Number(one("days")) || 7;
  const log = isNew
    ? { runs: [], counts: {}, monthTotal: 0 }
    : await runLog(admin, automationId, { status, days }, countSteps(definition.steps));
  const openRun = one("run");
  const detail =
    tab === "log" && openRun && !isNew
      ? await runDetail(admin, automationId, openRun)
      : null;

  // Responses to test with: the newest completed ones.
  const { data: recent } = await admin
    .from("responses")
    .select("id, completed_at")
    .eq("form_id", formId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(15);
  const ids = (recent ?? []).map((r) => r.id);
  const { data: numbers } = ids.length
    ? await admin
        .from("response_numbers")
        .select("response_id, number")
        .in("response_id", ids)
    : { data: [] };
  const testResponses =
    tab === "builder"
      ? await Promise.all(
          (recent ?? []).map(async (r) => {
            const ctx = await loadResponseContext(admin, r.id).catch(() => null);
            const n = numbers?.find((x) => x.response_id === r.id)?.number;
            return {
              id: r.id,
              label: `${ctx ? respondentLabel(ctx) : "Someone"}${n ? ` · #${n}` : ""}`,
            };
          }),
        )
      : [];

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-6">
      <Link
        href={`/forms/${formId}/integrations?section=automations`}
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
      >
        <ChevronLeft className="size-4" /> Automations
      </Link>
      <AutomationBuilder
        key={automation.id}
        formId={formId}
        formTitle={form.title}
        schema={schema}
        automation={{
          id: automation.id,
          name: automation.name,
          enabled: automation.enabled,
          pausedReason: automation.paused_reason,
          version: automation.version,
          trigger: triggerValue,
          definition,
        }}
        problems={problems}
        options={check.options}
        canEdit={canEdit(workspace.role) && entitlements.automations}
        lockedPlan={entitlements.automations ? null : minimumPlan("automations")}
        lockedSteps={Object.fromEntries(
          (
            [
              ["wait", "automation_waits"],
              ["start_approval", "approvals"],
              ["ask_signatures", "signatures"],
            ] as const
          ).flatMap(([kind, feature]) =>
            entitlements[feature] ? [] : [[kind, minimumPlan(feature) ?? "a paid plan"]],
          ),
        )}
        stepLimit={entitlements.automation_steps}
        runsThisMonth={log.monthTotal}
        runLimit={entitlements.automation_runs_per_month}
        testResponses={testResponses}
        tab={tab}
      >
        {tab === "log" && !isNew && (
          <RunLogView
            formId={formId}
            automationId={automationId}
            definition={definition}
            log={log}
            detail={detail}
            filter={{ status, days }}
            runLimit={entitlements.automation_runs_per_month}
            canAct={canEdit(workspace.role)}
          />
        )}
      </AutomationBuilder>
    </div>
  );
}
