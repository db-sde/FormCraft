"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FlaskConical,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { confirmDialog } from "@/components/ui/confirm";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Condition } from "@/domains/forms/schema/logic-model";
import {
  STEP_HINTS,
  STEP_KINDS,
  STEP_LABELS,
  STEP_OUTPUTS,
  TRIGGER_KINDS,
  TRIGGER_LABELS,
  newStep,
  scheduleSummary,
  triggerSummary,
  type Definition,
  type Step,
  type StepKind,
  type Trigger,
  waitProblem,
} from "@/domains/automations/definition";
import {
  countSteps,
  findStep,
  numbering,
  renumberMap,
  stepsAbove,
} from "@/domains/automations/tree";
import { minutesLabel } from "@/domains/automations/schedule";
import type { BuilderOptions } from "@/domains/automations/manage";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { describeCondition } from "@/components/builder/logic/logic-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PlanBadge } from "@/components/shared/plan-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RunStatus } from "./run-status";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "cn";

/**
 * The automation builder (P3 spec 27, screen auto-01): the trigger, an
 * optional "Only continue if", then the steps, with "+" between them
 * and If / else branches side by side. The panel on the right edits the
 * selected card.
 */

type Selected = "trigger" | "condition" | string;

type Props = {
  formId: string;
  formTitle: string;
  schema: FormSchemaV1;
  automation: {
    id: string;
    name: string;
    enabled: boolean;
    pausedReason: string | null;
    version: number;
    trigger: Trigger;
    definition: Definition;
  };
  problems: string[];
  options: BuilderOptions;
  canEdit: boolean;
  lockedPlan: string | null;
  /** Steps the plan doesn't include, with the plan each needs (HF-110). */
  lockedSteps: Partial<Record<StepKind, string>>;
  stepLimit: number | null;
  runsThisMonth: number;
  runLimit: number | null;
  testResponses: { id: string; label: string }[];
  tab: "builder" | "log";
  children?: ReactNode;
};

const SELECT =
  "border-input bg-background fc-focus h-9 w-full rounded-md border px-2 text-sm disabled:opacity-60";

// --- tree edits (pure) -------------------------------------------------------------

type Place = { parent: string | null; branch: "yes" | "no" | null; index: number };

function mapList(steps: Step[], place: Place, fn: (list: Step[]) => Step[]): Step[] {
  if (place.parent === null) return fn(steps);
  return steps.map((s) => {
    if (s.id === place.parent && s.branches && place.branch) {
      return {
        ...s,
        branches: { ...s.branches, [place.branch]: fn(s.branches[place.branch]) },
      };
    }
    if (s.branches) {
      return {
        ...s,
        branches: {
          yes: mapList(s.branches.yes, place, fn),
          no: mapList(s.branches.no, place, fn),
        },
      };
    }
    return s;
  });
}

function updateStep(steps: Step[], id: string, fn: (s: Step) => Step): Step[] {
  return steps.map((s) => {
    if (s.id === id) return fn(s);
    if (s.branches) {
      return {
        ...s,
        branches: {
          yes: updateStep(s.branches.yes, id, fn),
          no: updateStep(s.branches.no, id, fn),
        },
      };
    }
    return s;
  });
}

function removeStep(steps: Step[], id: string): Step[] {
  return steps
    .filter((s) => s.id !== id)
    .map((s) =>
      s.branches
        ? {
            ...s,
            branches: {
              yes: removeStep(s.branches.yes, id),
              no: removeStep(s.branches.no, id),
            },
          }
        : s,
    );
}

function moveStep(steps: Step[], id: string, by: -1 | 1): Step[] {
  const i = steps.findIndex((s) => s.id === id);
  if (i >= 0) {
    const j = i + by;
    if (j < 0 || j >= steps.length) return steps;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  }
  return steps.map((s) =>
    s.branches
      ? {
          ...s,
          branches: {
            yes: moveStep(s.branches.yes, id, by),
            no: moveStep(s.branches.no, id, by),
          },
        }
      : s,
  );
}

// --- summaries -------------------------------------------------------------------------

function stepSummary(step: Step, options: BuilderOptions, schema: FormSchemaV1): string {
  const c = step.config as Record<string, unknown>;
  switch (step.kind) {
    case "send_email": {
      const to =
        c.to === "members"
          ? "To your team"
          : c.to === "address"
            ? `To ${String(c.address || "an address")}`
            : "To the respondent";
      return c.subject ? `${to} · "${String(c.subject)}"` : to;
    }
    case "sheets_row":
      return c.matchColumn
        ? `Find the row where ${String(c.matchColumn)} matches, ${c.addWhenMissing ? "else add" : "else skip"}`
        : "Choose a column to match";
    case "hubspot": {
      const deal = c.deal as { pipeline?: string; stage?: string } | null;
      return `Create or update contact${deal ? ` · deal in ${deal.pipeline || "a pipeline"}, stage ${deal.stage || "?"}` : ""}`;
    }
    case "webhook":
      return (
        options.webhooks.find((w) => w.id === c.endpointId)?.label ?? "Choose a webhook"
      );
    case "send_to_app":
      return options.apps.find((a) => a.id === c.linkId)?.label ?? "Choose an app";
    case "create_document":
      return (
        options.templates.find((t) => t.id === c.templateId)?.label ?? "Choose a template"
      );
    case "start_approval":
      return c.wait
        ? "This form's approval flow · wait for the decision"
        : "This form's approval flow";
    case "ask_signatures":
      return c.wait
        ? "This form's signing setup · wait until everyone signs"
        : "This form's signing setup";
    case "wait": {
      if (c.mode === "delay") return minutesLabel(Number(c.minutes));
      const q =
        options.questions.find((x) => x.id === c.questionId)?.label ?? "a date answer";
      const off = Number(c.offsetMinutes ?? 0);
      return off === 0
        ? `Until ${q}`
        : `${minutesLabel(off)} ${off < 0 ? "before" : "after"} ${q}`;
    }
    case "if_else": {
      const when = c.when as {
        kind: string;
        status?: string;
        condition?: Condition;
        stepId?: string;
        outcome?: string;
      };
      if (when.kind === "approval")
        return `Approval is ${when.status === "rejected" ? "Rejected" : "Approved"}`;
      if (when.kind === "signing") return `Signing is ${when.status}`;
      if (when.kind === "step")
        return `${when.stepId?.replace("step", "Step ")} ${when.outcome === "failed" ? "failed" : "worked"}`;
      return when.condition
        ? describeCondition(when.condition, schema)
        : "Choose a condition";
    }
  }
}

// --- the builder ----------------------------------------------------------------------------

export function AutomationBuilder(props: Props) {
  const { formId, automation, options, schema, canEdit } = props;
  const router = useRouter();
  const [name, setName] = useState(automation.name);
  const [trigger, setTrigger] = useState<Trigger>(automation.trigger);
  const [definition, setDefinition] = useState<Definition>(automation.definition);
  const [enabled, setEnabled] = useState(automation.enabled && !automation.pausedReason);
  const [selected, setSelected] = useState<Selected>("trigger");
  const phone = useMediaQuery("(max-width: 767px)");
  const [sheetOpen, setSheetOpen] = useState(false);
  const choose = (next: Selected) => {
    setSelected(next);
    if (phone) setSheetOpen(true);
  };
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // A new automation's first save moves to its own address, which mounts
  // the builder afresh: the "Saved." it said comes along (round-two run).
  useEffect(() => {
    if (automation.id === "new") return;
    const key = `automation-saved:${automation.id}`;
    const text = sessionStorage.getItem(key);
    if (text === null) return;
    sessionStorage.removeItem(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mounting
    setMessage({ ok: true, text });
  }, [automation.id]);
  const [problems, setProblems] = useState<string[]>(props.problems);
  const [testing, setTesting] = useState(false);
  /** "New automation" is a draft until its first Save (HF-111). */
  const isNew = automation.id === "new";

  // What would stop it being turned on, checked again as it changes, so
  // the list clears once a problem is fixed (HF-111).
  // Also when they come back to the tab: a problem fixed elsewhere (an
  // account connected, a question added) clears without a reload
  // (round-two retest HF-111).
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible") setRecheck((n) => n + 1);
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);
  useEffect(() => {
    if ((!dirty && recheck === 0) || !canEdit) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/forms/${formId}/automations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ check: true, trigger, definition }),
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((d: { ok?: boolean; problems?: string[] }) => {
          if (d.ok && d.problems) setProblems(d.problems);
        })
        .catch(() => {});
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dirty, recheck, canEdit, formId, trigger, definition]);

  const numbers = useMemo(() => numbering(definition.steps), [definition.steps]);
  const total = countSteps(definition.steps);
  const editable = canEdit;

  function changeSteps(next: Step[], select?: string) {
    const { steps, ids } = renumberMap(next);
    setDefinition((d) => ({ ...d, steps }));
    setDirty(true);
    if (select) setSelected(ids.get(select) ?? select);
    else if (selected !== "trigger" && selected !== "condition")
      setSelected(ids.get(selected) ?? "trigger");
  }

  function insert(place: Place, kind: StepKind) {
    const step = newStep(definition.steps, kind);
    const added: Step[] = [step];
    // "Wait for the decision" adds an If / else on Approved below it.
    if (kind === "start_approval") {
      const branch = newStep([...definition.steps, step], "if_else");
      added.push(branch);
    }
    changeSteps(
      mapList(definition.steps, place, (list) => [
        ...list.slice(0, place.index),
        ...added,
        ...list.slice(place.index),
      ]),
      step.id,
    );
  }

  async function save(nextEnabled = enabled): Promise<boolean> {
    setSaving(true);
    setMessage(null);
    const res = await fetch(
      isNew
        ? `/api/forms/${formId}/automations`
        : `/api/forms/${formId}/automations/${automation.id}`,
      {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, trigger, definition, enabled: nextEnabled }),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      message?: string;
      problems?: string[];
    };
    setSaving(false);
    if (!res.ok || !data.ok) {
      setMessage({ ok: false, text: data.message ?? "That didn't save." });
      if (data.problems) setProblems(data.problems);
      return false;
    }
    setProblems(data.problems ?? []);
    setEnabled(nextEnabled);
    setDirty(false);
    setMessage({ ok: true, text: nextEnabled ? "Saved. It's on." : "Saved." });
    if (isNew && data.id) {
      try {
        sessionStorage.setItem(
          `automation-saved:${data.id}`,
          nextEnabled ? "Saved. It's on." : "Saved.",
        );
      } catch {
        // Storage off: the message just doesn't follow.
      }
      router.replace(`/forms/${formId}/automations/${data.id}`);
    } else router.refresh();
    return true;
  }

  async function duplicate() {
    setSaving(true);
    const res = await fetch(`/api/forms/${formId}/automations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ copyOf: automation.id }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };
    setSaving(false);
    if (!res.ok || !data.id) {
      setMessage({ ok: false, text: data.message ?? "Couldn't duplicate it." });
      return;
    }
    router.push(`/forms/${formId}/automations/${data.id}`);
  }

  async function remove() {
    const ok = await confirmDialog({
      title: `Delete “${automation.name}”?`,
      description:
        "Its run log goes too, and runs still in progress stop where they are. This can't be undone.",
      destructive: true,
    });
    if (!ok) return;
    setSaving(true);
    const res = await fetch(`/api/forms/${formId}/automations/${automation.id}`, {
      method: "DELETE",
    });
    setSaving(false);
    if (!res.ok) {
      setMessage({ ok: false, text: "Couldn't delete it. Try again." });
      return;
    }
    router.push(`/forms/${formId}/integrations?section=automations`);
  }

  const step =
    selected !== "trigger" && selected !== "condition"
      ? findStep(definition.steps, selected)
      : null;

  const panel = (
    <>
      {selected === "trigger" && (
        <TriggerPanel
          trigger={trigger}
          schema={schema}
          options={options}
          editable={editable}
          lockedSteps={props.lockedSteps}
          onChange={(t) => {
            setTrigger(t);
            setDirty(true);
          }}
        />
      )}
      {selected === "condition" && (
        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">Only continue if</h3>
          <p className="text-muted-foreground text-sm">
            Runs only for responses that match. Others don&apos;t start a run and
            don&apos;t count toward the month.
          </p>
          <ConditionEditor
            schema={schema}
            value={definition.condition ?? undefined}
            onChange={(condition) => {
              setDefinition((d) => ({ ...d, condition: condition ?? null }));
              setDirty(true);
            }}
            label="Only continue if"
          />
        </div>
      )}
      {step && (
        <StepPanel
          key={step.id}
          step={step}
          number={numbers.get(step.id)}
          steps={definition.steps}
          schema={schema}
          options={options}
          editable={editable}
          onChange={(next) =>
            changeSteps(updateStep(definition.steps, step.id, () => next))
          }
          onRemove={() => {
            changeSteps(removeStep(definition.steps, step.id));
            setSelected("trigger");
          }}
          onMove={(by) => changeSteps(moveStep(definition.steps, step.id, by), step.id)}
        />
      )}
    </>
  );
  const panelTitle =
    selected === "trigger"
      ? "Trigger"
      : selected === "condition"
        ? "Only continue if"
        : step
          ? `Step ${numbers.get(step.id) ?? ""}`.trim()
          : "Settings";

  return (
    <div className="flex flex-col gap-4" data-testid="automation-builder">
      <header className="flex flex-wrap items-center gap-3">
        {/* On a phone the name has the whole row (HF-126). */}
        <div className="min-w-0 flex-1 max-md:basis-full">
          <Input
            aria-label="Automation name"
            value={name}
            disabled={!editable}
            maxLength={120}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
            className="h-10 text-lg font-semibold md:max-w-[420px]"
          />
          <p
            className="text-muted-foreground mt-1 text-[13px] break-words"
            data-testid="automation-meta"
          >
            {isNew ? "Not saved yet" : `Version ${automation.version}`} · {total} of{" "}
            {props.stepLimit ?? "unlimited"} steps ·{" "}
            {props.runsThisMonth.toLocaleString("en-US")} runs this month
            {props.runLimit !== null && ` of ${props.runLimit.toLocaleString("en-US")}`}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch
            checked={enabled}
            disabled={!editable || saving}
            onCheckedChange={(on) => void save(on)}
            aria-label="Run this automation"
          />
          {enabled ? "On" : "Off"}
        </label>
        {!isNew && (
          <Button
            type="button"
            variant="outline"
            disabled={!editable || saving}
            onClick={() => setTesting(true)}
          >
            <FlaskConical className="size-4" /> Test with a response
          </Button>
        )}
        <Button type="button" disabled={!editable || saving} onClick={() => void save()}>
          {saving ? "Saving…" : dirty || isNew ? "Save" : "Saved"}
        </Button>
        {!isNew && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={!editable || saving}>
              <Button type="button" variant="ghost" size="icon" aria-label="More actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void duplicate()}>
                <Copy className="size-4" /> Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void remove()}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="size-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {automation.pausedReason && (
        <p
          className="border-destructive/40 bg-destructive/5 text-destructive rounded-md border px-3 py-2 text-sm"
          role="status"
        >
          {automation.pausedReason}
        </p>
      )}
      {props.lockedPlan && (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          Automations are available on {props.lockedPlan} and up.{" "}
          <PlanBadge plan={props.lockedPlan} />
        </p>
      )}
      {message && (
        <p
          role="status"
          className={cn(
            "text-sm",
            message.ok ? "text-muted-foreground" : "text-destructive",
          )}
        >
          {message.text}
        </p>
      )}
      {problems.length > 0 && (
        <div
          className="rounded-md border border-[#E7C66A] bg-[#FFF8E5] px-3 py-2 text-sm text-[#5c4306]"
          data-testid="automation-problems"
        >
          <p className="font-semibold">Before it can be turned on:</p>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <nav className="border-border flex gap-1 border-b" aria-label="Automation">
        {(isNew ? (["builder"] as const) : (["builder", "log"] as const)).map((t) => (
          <Link
            key={t}
            href={`/forms/${formId}/automations/${automation.id}${t === "log" ? "?tab=log" : ""}`}
            aria-current={props.tab === t ? "page" : undefined}
            className={cn(
              "fc-focus -mb-px border-b-2 px-3 py-2 text-sm font-semibold",
              props.tab === t
                ? "border-foreground"
                : "text-muted-foreground border-transparent",
            )}
          >
            {t === "builder" ? "Builder" : "Run log"}
          </Link>
        ))}
      </nav>

      {props.tab === "log" ? (
        props.children
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div
            className="flex flex-col items-stretch gap-0"
            data-testid="automation-chain"
          >
            <Card
              label="Trigger"
              title={TRIGGER_LABELS[trigger.kind]}
              summary={triggerSummary(trigger, props.formTitle)}
              selected={selected === "trigger"}
              onSelect={() => choose("trigger")}
              testId="card-trigger"
            />
            <Line />
            <Card
              label="Only continue if"
              title={
                definition.condition
                  ? describeCondition(definition.condition, schema)
                  : "Every response"
              }
              summary={
                definition.condition
                  ? ""
                  : "Add a condition to run only for some responses"
              }
              selected={selected === "condition"}
              onSelect={() => choose("condition")}
              muted={!definition.condition}
              testId="card-condition"
            />
            <StepList
              steps={definition.steps}
              place={{ parent: null, branch: null }}
              numbers={numbers}
              selected={selected}
              onSelect={choose}
              onInsert={insert}
              editable={editable}
              lockedSteps={props.lockedSteps}
              problems={problems}
              summary={(s) => stepSummary(s, options, schema)}
            />
          </div>

          {phone ? (
            // A step's settings open in a sheet over the chain on a
            // phone, not below every step (HF-126).
            <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen} title={panelTitle}>
              <div data-testid="automation-panel">{panel}</div>
            </BottomSheet>
          ) : (
            <aside
              className="border-border bg-card h-fit rounded-[10px] border p-4 lg:sticky lg:top-4"
              data-testid="automation-panel"
            >
              {panel}
            </aside>
          )}
        </div>
      )}

      <TestDialog
        open={testing}
        onOpenChange={setTesting}
        formId={formId}
        automationId={automation.id}
        responses={props.testResponses}
        steps={definition.steps}
        dirty={dirty}
        save={() => save()}
      />
    </div>
  );
}

function Line() {
  return <div aria-hidden className="bg-border mx-auto h-4 w-px" />;
}

function Card({
  label,
  title,
  summary,
  selected,
  onSelect,
  muted,
  testId,
  number,
  problems = [],
}: {
  label: string;
  title: string;
  summary: string;
  selected: boolean;
  onSelect: () => void;
  muted?: boolean;
  testId?: string;
  number?: number;
  /** This step's own problems, shown on it (HF-111). */
  problems?: string[];
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid={testId}
      aria-pressed={selected}
      className={cn(
        "fc-focus bg-card w-full rounded-[10px] border p-3 text-left transition-colors",
        selected
          ? "border-foreground ring-foreground/10 ring-2"
          : "border-border hover:border-foreground/40",
        muted && !selected && "border-dashed",
      )}
    >
      <span className="text-muted-foreground flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] uppercase">
        {number !== undefined && (
          <span className="bg-foreground text-background grid size-5 place-items-center rounded-full text-[11px] tracking-normal">
            {number}
          </span>
        )}
        {label}
      </span>
      <span className="mt-1 block font-semibold">{title}</span>
      {summary && (
        <span className="text-muted-foreground mt-0.5 block text-[13px]">{summary}</span>
      )}
      {problems.map((p) => (
        <span key={p} className="text-destructive mt-1 block text-[12.5px]">
          {p}
        </span>
      ))}
    </button>
  );
}

function Inserter({
  onInsert,
  editable,
  lockedSteps,
  label,
}: {
  onInsert: (kind: StepKind) => void;
  editable: boolean;
  /** Steps the plan doesn't include, with the plan each needs (HF-110). */
  lockedSteps: Partial<Record<StepKind, string>>;
  label: string;
}) {
  return (
    <div className="flex flex-col items-center">
      <Line />
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={!editable}>
          <button
            type="button"
            aria-label={label}
            className="fc-focus border-border bg-background hover:bg-accent grid size-7 place-items-center rounded-full border disabled:opacity-50"
          >
            <Plus className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-72" data-testid="step-picker">
          {STEP_KINDS.map((kind) => {
            const locked = lockedSteps[kind];
            return (
              <DropdownMenuItem
                key={kind}
                disabled={Boolean(locked)}
                onSelect={() => onInsert(kind)}
                className="flex flex-col items-start gap-0"
              >
                <span className="flex items-center gap-2 font-semibold">
                  {STEP_LABELS[kind]} {locked && <PlanBadge plan={locked} />}
                </span>
                <span className="text-muted-foreground text-xs">{STEP_HINTS[kind]}</span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <Line />
    </div>
  );
}

function StepList({
  steps,
  place,
  numbers,
  selected,
  onSelect,
  onInsert,
  editable,
  lockedSteps,
  problems,
  summary,
}: {
  steps: Step[];
  place: Omit<Place, "index">;
  numbers: Map<string, number>;
  selected: Selected;
  onSelect: (id: string) => void;
  onInsert: (place: Place, kind: StepKind) => void;
  editable: boolean;
  /** Steps the plan doesn't include, with the plan each needs (HF-110). */
  lockedSteps: Partial<Record<StepKind, string>>;
  /** Every problem; each card shows those that name its step. */
  problems: string[];
  summary: (s: Step) => string;
}) {
  const own = (n: number | undefined) =>
    n === undefined
      ? []
      : problems
          .filter((p) => p.startsWith(`Step ${n}:`) || p.startsWith(`Step ${n} `))
          .map((p) => p.replace(new RegExp(`^Step ${n}: `), ""));
  const inserter = (index: number) => (
    <Inserter
      key={`add-${index}`}
      editable={editable}
      lockedSteps={lockedSteps}
      label={
        index === steps.length
          ? "Add a step at the end"
          : `Add a step before step ${index + 1}`
      }
      onInsert={(kind) => onInsert({ ...place, index }, kind)}
    />
  );
  return (
    <>
      {steps.map((s, i) => (
        <div key={s.id} className="flex flex-col">
          {inserter(i)}
          <Card
            label={STEP_LABELS[s.kind]}
            title={s.kind === "if_else" ? summary(s) : STEP_LABELS[s.kind]}
            summary={s.kind === "if_else" ? "" : summary(s)}
            number={numbers.get(s.id)}
            selected={selected === s.id}
            onSelect={() => onSelect(s.id)}
            testId={`card-${s.id}`}
            problems={own(numbers.get(s.id))}
          />
          {s.branches && (
            <div
              className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2"
              data-testid={`branches-${s.id}`}
            >
              {(["yes", "no"] as const).map((b) => (
                <div
                  key={b}
                  className="border-border rounded-[10px] border border-dashed p-2"
                >
                  <p
                    className={cn(
                      "text-[12px] font-bold",
                      b === "yes"
                        ? "text-[var(--chip-live-fg)]"
                        : "text-muted-foreground",
                    )}
                  >
                    {b === "yes" ? "Yes" : "No"}
                  </p>
                  <StepList
                    steps={s.branches![b]}
                    place={{ parent: s.id, branch: b }}
                    numbers={numbers}
                    selected={selected}
                    onSelect={onSelect}
                    onInsert={onInsert}
                    editable={editable}
                    lockedSteps={lockedSteps}
                    problems={problems}
                    summary={summary}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {inserter(steps.length)}
    </>
  );
}

// --- the panels ---------------------------------------------------------------------------

function TriggerPanel({
  trigger,
  schema,
  options,
  editable,
  lockedSteps,
  onChange,
}: {
  trigger: Trigger;
  schema: FormSchemaV1;
  options: BuilderOptions;
  editable: boolean;
  /** Steps the plan doesn't include, with the plan each needs (HF-110). */
  lockedSteps: Partial<Record<StepKind, string>>;
  onChange: (t: Trigger) => void;
}) {
  const defaults: Record<Trigger["kind"], Trigger> = {
    new_response: { kind: "new_response", includePartial: false },
    response_edited: { kind: "response_edited", questions: [] },
    approval_decided: { kind: "approval_decided", outcome: "either" },
    payment_received: { kind: "payment_received", minimumAmount: null },
    signing_finished: { kind: "signing_finished", alsoDeclinedOrExpired: false },
    schedule: {
      kind: "schedule",
      schedule: {
        every: "week",
        time: "09:00",
        weekday: 1,
        monthday: 1,
        window: "since_last",
      },
      filter: null,
    },
  };
  return (
    <div className="flex flex-col gap-3" data-testid="trigger-panel">
      <h3 className="font-semibold">Trigger</h3>
      <Label htmlFor="trigger-kind">Runs when</Label>
      <select
        id="trigger-kind"
        className={SELECT}
        value={trigger.kind}
        disabled={!editable}
        onChange={(e) => onChange(defaults[e.target.value as Trigger["kind"]])}
      >
        {TRIGGER_KINDS.map((k) => (
          <option
            key={k}
            value={k}
            disabled={k === "schedule" && Boolean(lockedSteps.wait)}
          >
            {TRIGGER_LABELS[k]}
            {k === "schedule" && lockedSteps.wait ? ` (${lockedSteps.wait})` : ""}
          </option>
        ))}
      </select>
      {trigger.kind === "new_response" && (
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={trigger.includePartial}
            disabled={!editable}
            onCheckedChange={(on) => onChange({ ...trigger, includePartial: on })}
            aria-label="Include partial responses"
          />
          Include partial responses (left for 30 minutes)
        </label>
      )}
      {trigger.kind === "response_edited" && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium">
            Only when these questions changed (none: any)
          </legend>
          {options.questions.map((q) => (
            <label key={q.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={!editable}
                checked={trigger.questions.includes(q.id)}
                onChange={(e) =>
                  onChange({
                    ...trigger,
                    questions: e.target.checked
                      ? [...trigger.questions, q.id]
                      : trigger.questions.filter((x) => x !== q.id),
                  })
                }
              />
              {q.label}
            </label>
          ))}
        </fieldset>
      )}
      {trigger.kind === "approval_decided" && (
        <>
          <Label htmlFor="trigger-outcome">Decision</Label>
          <select
            id="trigger-outcome"
            className={SELECT}
            disabled={!editable}
            value={trigger.outcome}
            onChange={(e) =>
              onChange({
                ...trigger,
                outcome: e.target.value as "approved" | "rejected" | "either",
              })
            }
          >
            <option value="either">Approved or rejected</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </>
      )}
      {trigger.kind === "payment_received" && (
        <>
          <Label htmlFor="trigger-min">Minimum amount (blank for any)</Label>
          <Input
            id="trigger-min"
            type="number"
            min={0}
            disabled={!editable}
            value={trigger.minimumAmount ?? ""}
            onChange={(e) =>
              onChange({
                ...trigger,
                minimumAmount:
                  e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
              })
            }
          />
        </>
      )}
      {trigger.kind === "signing_finished" && (
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={trigger.alsoDeclinedOrExpired}
            disabled={!editable}
            onCheckedChange={(on) => onChange({ ...trigger, alsoDeclinedOrExpired: on })}
            aria-label="Also on Declined or Expired"
          />
          Also on Declined or Expired
        </label>
      )}
      {trigger.kind === "schedule" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="sched-every">Every</Label>
              <select
                id="sched-every"
                className={SELECT}
                disabled={!editable}
                value={trigger.schedule.every}
                onChange={(e) =>
                  onChange({
                    ...trigger,
                    schedule: {
                      ...trigger.schedule,
                      every: e.target.value as "day" | "week" | "month",
                    },
                  })
                }
              >
                <option value="day">Day</option>
                <option value="week">Week</option>
                <option value="month">Month</option>
              </select>
            </div>
            <div>
              <Label htmlFor="sched-time">At</Label>
              <Input
                id="sched-time"
                type="time"
                disabled={!editable}
                value={trigger.schedule.time}
                onChange={(e) =>
                  onChange({
                    ...trigger,
                    schedule: { ...trigger.schedule, time: e.target.value || "09:00" },
                  })
                }
              />
            </div>
          </div>
          {trigger.schedule.every === "week" && (
            <select
              aria-label="Day of the week"
              className={SELECT}
              disabled={!editable}
              value={trigger.schedule.weekday}
              onChange={(e) =>
                onChange({
                  ...trigger,
                  schedule: { ...trigger.schedule, weekday: Number(e.target.value) },
                })
              }
            >
              {[
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
              ].map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </select>
          )}
          {trigger.schedule.every === "month" && (
            <Input
              aria-label="Day of the month"
              type="number"
              min={1}
              max={28}
              disabled={!editable}
              value={trigger.schedule.monthday}
              onChange={(e) =>
                onChange({
                  ...trigger,
                  schedule: {
                    ...trigger.schedule,
                    monthday: Math.min(28, Math.max(1, Number(e.target.value) || 1)),
                  },
                })
              }
            />
          )}
          <select
            aria-label="Which responses"
            className={SELECT}
            disabled={!editable}
            value={trigger.schedule.window}
            onChange={(e) =>
              onChange({
                ...trigger,
                schedule: {
                  ...trigger.schedule,
                  window: e.target.value as "since_last" | "all",
                },
              })
            }
          >
            <option value="since_last">Responses since the last run</option>
            <option value="all">Every matching response</option>
          </select>
          <p className="text-muted-foreground text-xs">
            {scheduleSummary(trigger.schedule)}, in the form&apos;s time zone. At most 500
            responses a run.
          </p>
          <ConditionEditor
            schema={schema}
            value={trigger.filter ?? undefined}
            onChange={(filter) => onChange({ ...trigger, filter: filter ?? null })}
            label="Responses where"
          />
        </div>
      )}
    </div>
  );
}

function StepPanel({
  step,
  number,
  steps,
  schema,
  options,
  editable,
  onChange,
  onRemove,
  onMove,
}: {
  step: Step;
  number: number | undefined;
  steps: Step[];
  schema: FormSchemaV1;
  options: BuilderOptions;
  editable: boolean;
  onChange: (s: Step) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  const c = step.config as Record<string, unknown>;
  const set = (patch: Record<string, unknown>) =>
    onChange({ ...step, config: { ...c, ...patch } });
  const above = stepsAbove(steps, step.id);
  const numbers = numbering(steps);
  const [lastField, setLastField] = useState<string>("body");
  const tags = [
    ...options.tags.map((t) => ({ tag: t.tag, label: `${t.label} · {{${t.tag}}}` })),
    ...above.flatMap((s) =>
      (STEP_OUTPUTS[s.kind] ?? []).map((o) => ({
        tag: `${s.id}.${o.name}`,
        label: `Step ${numbers.get(s.id)}: ${o.label} · {{${s.id}.${o.name}}}`,
      })),
    ),
  ];
  const text = (
    key: string,
    label: string,
    opts: { area?: boolean; placeholder?: string } = {},
  ) => {
    const props = {
      id: `f-${step.id}-${key}`,
      value: String(c[key] ?? ""),
      disabled: !editable,
      placeholder: opts.placeholder,
      onFocus: () => setLastField(key),
      onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }),
    };
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={props.id}>{label}</Label>
        {opts.area ? <Textarea rows={6} {...props} /> : <Input {...props} />}
      </div>
    );
  };
  const tagPicker = (fields: string[]) => (
    <select
      aria-label="Insert a tag"
      className={SELECT}
      disabled={!editable}
      value=""
      onChange={(e) => {
        const tag = e.target.value;
        if (!tag) return;
        const key = fields.includes(lastField) ? lastField : fields[0];
        set({ [key]: `${String(c[key] ?? "")}{{${tag}}}` });
      }}
    >
      <option value="">Insert a tag…</option>
      {tags.map((t) => (
        <option key={t.tag} value={t.tag}>
          {t.label}
        </option>
      ))}
    </select>
  );
  const outputs = STEP_OUTPUTS[step.kind];

  return (
    <div className="flex flex-col gap-3" data-testid="step-panel">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-semibold">
          {number ? `${number}. ` : ""}
          {STEP_LABELS[step.kind]}
        </h3>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Move up"
          disabled={!editable}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Move down"
          disabled={!editable}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Delete step"
          disabled={!editable}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>

      {step.kind === "send_email" && (
        <>
          <Label htmlFor={`to-${step.id}`}>To</Label>
          <select
            id={`to-${step.id}`}
            className={SELECT}
            disabled={!editable}
            value={String(c.to)}
            onChange={(e) => set({ to: e.target.value })}
          >
            <option value="respondent">The respondent</option>
            <option value="members">Your team (the form&apos;s email recipients)</option>
            <option value="address">An address</option>
          </select>
          {c.to === "address" &&
            text("address", "Address", {
              placeholder: "admissions@example.com or {{answer.email}}",
            })}
          {text("subject", "Subject")}
          {text("body", "Message", { area: true })}
          {tagPicker(
            c.to === "address" ? ["subject", "body", "address"] : ["subject", "body"],
          )}
          {above.some((s) => s.kind === "create_document") && (
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-medium">Attach</legend>
              {above
                .filter((s) => s.kind === "create_document")
                .map((s) => {
                  const attach = (c.attach as string[]) ?? [];
                  return (
                    <label key={s.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        disabled={!editable}
                        checked={attach.includes(s.id)}
                        onChange={(e) =>
                          set({
                            attach: e.target.checked
                              ? [...attach, s.id]
                              : attach.filter((x) => x !== s.id),
                          })
                        }
                      />
                      The document from step {numbers.get(s.id)}
                    </label>
                  );
                })}
            </fieldset>
          )}
        </>
      )}

      {step.kind === "sheets_row" && (
        <>
          <p className="text-muted-foreground text-sm">
            Uses the form&apos;s Google Sheets connection. The row gets the same columns
            the Sheets integration writes.
          </p>
          {text("matchColumn", "Find the row where this column", {
            placeholder: "Email",
          })}
          {text("matchValue", "matches", { placeholder: "{{answer.email}}" })}
          {tagPicker(["matchValue"])}
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={Boolean(c.addWhenMissing)}
              disabled={!editable}
              onCheckedChange={(on) => set({ addWhenMissing: on })}
              aria-label="Add a row when none matches"
            />
            Add a row when none matches
          </label>
        </>
      )}

      {step.kind === "hubspot" && (
        <>
          <p className="text-muted-foreground text-sm">
            Creates or updates the contact with the fields mapped in Integrations →
            HubSpot.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={Boolean(c.deal)}
              disabled={!editable}
              onCheckedChange={(on) =>
                set({
                  deal: on
                    ? { pipeline: "default", stage: "", name: "{{form.title}}" }
                    : null,
                })
              }
              aria-label="Also add a deal"
            />
            Also add a deal
          </label>
          {Boolean(c.deal) &&
            (() => {
              const deal = c.deal as { pipeline: string; stage: string; name: string };
              const setDeal = (patch: Partial<typeof deal>) =>
                set({ deal: { ...deal, ...patch } });
              return (
                <div className="grid gap-2">
                  <Label htmlFor={`pipe-${step.id}`}>Pipeline ID</Label>
                  <Input
                    id={`pipe-${step.id}`}
                    disabled={!editable}
                    value={deal.pipeline}
                    onChange={(e) => setDeal({ pipeline: e.target.value })}
                  />
                  <Label htmlFor={`stage-${step.id}`}>Stage ID</Label>
                  <Input
                    id={`stage-${step.id}`}
                    disabled={!editable}
                    value={deal.stage}
                    onChange={(e) => setDeal({ stage: e.target.value })}
                  />
                  <Label htmlFor={`deal-${step.id}`}>Deal name</Label>
                  <Input
                    id={`deal-${step.id}`}
                    disabled={!editable}
                    value={deal.name}
                    onChange={(e) => setDeal({ name: e.target.value })}
                  />
                </div>
              );
            })()}
        </>
      )}

      {step.kind === "webhook" && (
        <>
          <Label htmlFor={`hook-${step.id}`}>Webhook</Label>
          <select
            id={`hook-${step.id}`}
            className={SELECT}
            disabled={!editable}
            value={String(c.endpointId ?? "")}
            onChange={(e) => set({ endpointId: e.target.value || null })}
          >
            <option value="">Choose…</option>
            {options.webhooks.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground text-xs">
            POSTs JSON signed with HMAC-SHA256 in X-Haikuform-Signature. Add webhooks in
            Integrations → Webhooks.
          </p>
        </>
      )}

      {step.kind === "send_to_app" && (
        <>
          <Label htmlFor={`app-${step.id}`}>App</Label>
          <select
            id={`app-${step.id}`}
            className={SELECT}
            disabled={!editable}
            value={String(c.linkId ?? "")}
            onChange={(e) => set({ linkId: e.target.value || null })}
          >
            <option value="">Choose…</option>
            {options.apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground text-xs">
            Uses the app&apos;s field mapping from Integrations → Apps, even when that
            link is off.
          </p>
        </>
      )}

      {step.kind === "create_document" && (
        <>
          <Label htmlFor={`tpl-${step.id}`}>Template</Label>
          <select
            id={`tpl-${step.id}`}
            className={SELECT}
            disabled={!editable}
            value={String(c.templateId ?? "")}
            onChange={(e) => set({ templateId: e.target.value || null })}
          >
            <option value="">Choose…</option>
            {options.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground text-xs">
            Edit templates in Workflows → PDF documents. Each run makes one document from
            your monthly allowance.
          </p>
        </>
      )}

      {(step.kind === "start_approval" || step.kind === "ask_signatures") && (
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={Boolean(c.wait)}
            disabled={!editable}
            onCheckedChange={(on) => set({ wait: on })}
            aria-label={
              step.kind === "start_approval"
                ? "Wait for the decision"
                : "Wait until everyone signs"
            }
          />
          {step.kind === "start_approval"
            ? "Wait for the decision"
            : "Wait until everyone signs"}
        </label>
      )}

      {step.kind === "wait" && (
        <WaitEditor step={step} options={options} editable={editable} set={set} />
      )}

      {step.kind === "if_else" && (
        <IfEditor
          step={step}
          above={above}
          numbers={numbers}
          schema={schema}
          editable={editable}
          set={set}
        />
      )}

      {outputs && (
        <div className="bg-accent/50 rounded-md p-2 text-[13px]">
          <p className="font-medium">Gives later steps</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {outputs.map((o) => (
              <li key={o.name}>
                <code className="bg-background rounded px-1.5 py-0.5 text-[12px]">{`{{${step.id}.${o.name}}}`}</code>
              </li>
            ))}
          </ul>
          {step.kind === "create_document" && (
            <p className="text-muted-foreground mt-1">
              Attach the document in a Send email step. The link is valid 7 days.
            </p>
          )}
        </div>
      )}

      {step.kind !== "if_else" && step.kind !== "wait" && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium">If this step fails</legend>
          {(
            [
              [
                "stop",
                "Stop the run",
                "Later steps don't run. You can retry from this step.",
              ],
              [
                "skip",
                "Skip and carry on",
                "Steps that need this one's output are skipped too.",
              ],
            ] as const
          ).map(([v, label, hint]) => (
            <label key={v} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name={`fail-${step.id}`}
                className="mt-1"
                disabled={!editable}
                checked={step.onFail === v}
                onChange={() => onChange({ ...step, onFail: v })}
              />
              <span>
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground block text-xs">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

const UNITS = [
  ["minutes", 1],
  ["hours", 60],
  ["days", 1440],
] as const;

function splitMinutes(m: number): { n: number; unit: number } {
  const abs = Math.abs(m);
  if (abs && abs % 1440 === 0) return { n: abs / 1440, unit: 1440 };
  if (abs && abs % 60 === 0) return { n: abs / 60, unit: 60 };
  return { n: abs, unit: 1 };
}

function WaitEditor({
  step,
  options,
  editable,
  set,
}: {
  step: Step;
  options: BuilderOptions;
  editable: boolean;
  set: (patch: Record<string, unknown>) => void;
}) {
  const c = step.config as Record<string, unknown>;
  const dates = options.questions.filter((q) => q.type === "date");
  const mode = c.mode === "date" ? "date" : "delay";
  const length = splitMinutes(
    Number(mode === "delay" ? c.minutes : c.offsetMinutes) || 0,
  );
  // A delay is never quietly changed (HF-111): what's typed stays, and
  // a delay under 5 minutes or over 30 days says so and can't be saved.
  const amount = (n: number, unit: number) =>
    mode === "delay"
      ? set({ minutes: n * unit })
      : set({ offsetMinutes: (Number(c.offsetMinutes) < 0 ? -1 : 1) * n * unit });
  const tooFar = mode === "delay" ? waitProblem(Number(c.minutes)) : null;
  // A delay keeps its sign, so "-5" days shows as typed, not as 5.
  const shown = mode === "delay" && Number(c.minutes) < 0 ? -length.n : length.n;
  return (
    <div className="flex flex-col gap-2">
      <select
        aria-label="Wait for"
        className={SELECT}
        disabled={!editable}
        value={mode}
        onChange={(e) =>
          e.target.value === "date"
            ? set({
                mode: "date",
                questionId: dates[0]?.id ?? "",
                offsetMinutes: -1440,
                at: "09:00",
                minutes: undefined,
              })
            : set({
                mode: "delay",
                minutes: 1440,
                questionId: undefined,
                offsetMinutes: undefined,
                at: undefined,
              })
        }
      >
        <option value="delay">A delay</option>
        <option value="date">Until a date answer</option>
      </select>
      <div className="grid grid-cols-[1fr_1fr] gap-2">
        <Input
          aria-label="How long"
          type="number"
          min={mode === "delay" ? 1 : 0}
          disabled={!editable}
          value={shown}
          aria-invalid={tooFar ? true : undefined}
          aria-describedby={tooFar ? `${step.id}-wait-error` : undefined}
          onChange={(e) => amount(Number(e.target.value) || 0, length.unit)}
        />
        <select
          aria-label="Unit"
          className={SELECT}
          disabled={!editable}
          value={length.unit}
          onChange={(e) => amount(shown, Number(e.target.value))}
        >
          {UNITS.map(([label, v]) => (
            <option key={label} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {tooFar && (
        <p
          id={`${step.id}-wait-error`}
          role="alert"
          className="text-destructive text-[12.5px]"
        >
          {tooFar}
        </p>
      )}
      {mode === "date" && (
        <>
          <select
            aria-label="Before or after"
            className={SELECT}
            disabled={!editable}
            value={Number(c.offsetMinutes) < 0 ? "before" : "after"}
            onChange={(e) =>
              set({
                offsetMinutes:
                  Math.abs(Number(c.offsetMinutes) || 0) *
                  (e.target.value === "before" ? -1 : 1),
              })
            }
          >
            <option value="before">before</option>
            <option value="after">after</option>
          </select>
          <select
            aria-label="Date question"
            className={SELECT}
            disabled={!editable}
            value={String(c.questionId ?? "")}
            onChange={(e) => set({ questionId: e.target.value })}
          >
            {dates.length === 0 && (
              <option value="">The form has no date question</option>
            )}
            {dates.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
              </option>
            ))}
          </select>
          <Label htmlFor={`at-${step.id}`}>For a date with no time, at</Label>
          <Input
            id={`at-${step.id}`}
            type="time"
            disabled={!editable}
            value={String(c.at ?? "09:00")}
            onChange={(e) => set({ at: e.target.value || "09:00" })}
          />
        </>
      )}
      <p className="text-muted-foreground text-xs">
        From 5 minutes to 30 days. A run may last up to 90 days.
      </p>
    </div>
  );
}

function IfEditor({
  step,
  above,
  numbers,
  schema,
  editable,
  set,
}: {
  step: Step;
  above: Step[];
  numbers: Map<string, number>;
  schema: FormSchemaV1;
  editable: boolean;
  set: (patch: Record<string, unknown>) => void;
}) {
  const when = (step.config as { when: Record<string, unknown> }).when;
  const setWhen = (next: Record<string, unknown>) => set({ when: next });
  const kind = String(when.kind);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`when-${step.id}`}>Take the Yes path when</Label>
      <select
        id={`when-${step.id}`}
        className={SELECT}
        disabled={!editable}
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          setWhen(
            k === "answers"
              ? { kind: k, condition: { type: "all", conditions: [] } }
              : k === "approval"
                ? { kind: k, status: "approved" }
                : k === "signing"
                  ? { kind: k, status: "completed" }
                  : {
                      kind: k,
                      stepId: above.find((s) => s.kind !== "if_else")?.id ?? "step1",
                      outcome: "done",
                    },
          );
        }}
      >
        <option value="answers">The answers match</option>
        <option value="approval">The approval is decided</option>
        <option value="signing">The signing ends</option>
        <option value="step">An earlier step worked or failed</option>
      </select>
      {kind === "answers" && (
        <ConditionEditor
          schema={schema}
          value={(when.condition as Condition) ?? undefined}
          onChange={(condition) =>
            setWhen({ kind, condition: condition ?? { type: "all", conditions: [] } })
          }
          label="When"
        />
      )}
      {kind === "approval" && (
        <select
          aria-label="Approval is"
          className={SELECT}
          disabled={!editable}
          value={String(when.status)}
          onChange={(e) => setWhen({ kind, status: e.target.value })}
        >
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      )}
      {kind === "signing" && (
        <select
          aria-label="Signing is"
          className={SELECT}
          disabled={!editable}
          value={String(when.status)}
          onChange={(e) => setWhen({ kind, status: e.target.value })}
        >
          <option value="completed">Everyone signed</option>
          <option value="declined">Declined</option>
          <option value="expired">Expired</option>
        </select>
      )}
      {kind === "step" && (
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Step"
            className={SELECT}
            disabled={!editable}
            value={String(when.stepId)}
            onChange={(e) => setWhen({ ...when, stepId: e.target.value })}
          >
            {above
              .filter((s) => s.kind !== "if_else")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  Step {numbers.get(s.id)}: {STEP_LABELS[s.kind]}
                </option>
              ))}
          </select>
          <select
            aria-label="Outcome"
            className={SELECT}
            disabled={!editable}
            value={String(when.outcome)}
            onChange={(e) => setWhen({ ...when, outcome: e.target.value })}
          >
            <option value="done">worked</option>
            <option value="failed">failed</option>
          </select>
        </div>
      )}
      <p className="text-muted-foreground text-xs">If / else can nest 3 levels deep.</p>
    </div>
  );
}

// --- testing -------------------------------------------------------------------------------

type TestStep = {
  id: string;
  kind: StepKind;
  status: string;
  detail: string | null;
  error: string | null;
  input: string | null;
};

function TestDialog({
  open,
  onOpenChange,
  formId,
  automationId,
  responses,
  steps,
  dirty,
  save,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formId: string;
  automationId: string;
  responses: { id: string; label: string }[];
  steps: Step[];
  dirty: boolean;
  save: () => Promise<boolean>;
}) {
  const [responseId, setResponseId] = useState(responses[0]?.id ?? "");
  const [callApps, setCallApps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    status: string;
    error: string | null;
    steps: TestStep[];
    payloads: Record<string, unknown>;
    note?: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const numbers = numbering(steps);

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    if (dirty && !(await save())) {
      setBusy(false);
      setError("Save the automation first.");
      return;
    }
    const res = await fetch(`/api/forms/${formId}/automations/${automationId}/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responseId, callApps }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.message ?? "The test didn't run.");
      return;
    }
    setResult(data);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-[620px]"
        data-testid="test-dialog"
      >
        <DialogHeader>
          <DialogTitle>Test with a response</DialogTitle>
          <DialogDescription>
            Emails go only to you. Other steps show what they would send and call nothing,
            unless you turn on &quot;Call apps for real&quot;. Wait steps are skipped.
          </DialogDescription>
        </DialogHeader>
        {responses.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            There are no completed responses to test with yet.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <Label htmlFor="test-response">Response</Label>
            <select
              id="test-response"
              className={SELECT}
              value={responseId}
              onChange={(e) => setResponseId(e.target.value)}
            >
              {responses.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={callApps}
                onCheckedChange={setCallApps}
                aria-label="Call apps for real"
              />
              Call apps for real
            </label>
            <Button type="button" onClick={run} disabled={busy || !responseId}>
              {busy ? "Running…" : "Run the test"}
            </Button>
          </div>
        )}
        {error && (
          <p className="text-destructive text-sm" role="status">
            {error}
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-2" data-testid="test-result">
            <div className="flex items-center gap-2 text-sm">
              Result: <RunStatus status={result.status} />
              {result.error && <span className="text-destructive">{result.error}</span>}
            </div>
            {result.note && (
              <p className="text-muted-foreground text-[13px]" data-testid="test-note">
                {result.note}
              </p>
            )}
            <ol className="flex flex-col gap-2">
              {result.steps.map((s) => (
                <li
                  key={s.id}
                  className="border-border rounded-md border p-2 text-sm"
                  data-testid="test-step"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {numbers.get(s.id) ? `${numbers.get(s.id)}. ` : ""}
                      {STEP_LABELS[s.kind]}
                    </span>
                    <RunStatus
                      status={s.status === "would_send" ? "waiting" : s.status}
                      label={s.status === "would_send" ? "Would send" : undefined}
                    />
                  </div>
                  {s.detail && <p className="text-muted-foreground mt-0.5">{s.detail}</p>}
                  {s.error && <p className="text-destructive mt-0.5">{s.error}</p>}
                  {result.payloads[s.id] !== undefined && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-medium">
                        The exact payload
                      </summary>
                      <pre className="bg-accent mt-1 max-h-60 overflow-auto rounded p-2 text-[11px] whitespace-pre-wrap">
                        {JSON.stringify(result.payloads[s.id], null, 2)}
                      </pre>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
