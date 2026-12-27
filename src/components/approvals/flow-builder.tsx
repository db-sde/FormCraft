"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { readableRecall } from "@/domains/logic/recall-pattern";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  approverCount,
  MAX_ROUNDS,
  MAX_SUMMARY_ANSWERS,
  type Approver,
  type FlowInput,
  type StepInput,
} from "@/domains/approvals/flow";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { Toggle } from "@/components/doc-templates/delivery-settings";
import { useLiveStatus } from "@/components/integrations/live-status";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PlanLockNote, upgradeHref } from "@/components/shared/plan-gate";
import { approvalLimitsLine, BUSINESS } from "@/domains/approvals/limits-line";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Member = { id: string; name: string; email: string };

const START_LABEL: Record<FlowInput["startWhen"], string> = {
  every_response: "Every new response",
  matching: "Responses that match",
  automation_only: "Only when an automation starts it",
};
const TIMEOUT_LABEL: Record<FlowInput["timeoutAction"], string> = {
  notify: "Tell the form owners",
  approve: "Approve the step",
  reject: "Reject the response",
  backup: "Move to the backup approver",
};

const choiceQuestions = (schema: FormSchemaV1) =>
  schema.questions.filter(
    (q) =>
      (q.type === "single_select" || q.type === "dropdown") &&
      "options" in q.settings &&
      Array.isArray(q.settings.options),
  );

/**
 * The form's approval flow (P3 spec 26): steps one after another, each
 * with its approvers, "any one" or "everyone", and an optional
 * condition; then reminders, the timeout and what the respondent sees.
 */
export function ApprovalFlowBuilder({
  formId,
  schema,
  initial,
  saved,
  onEarlierVersion,
  members,
  allowed,
  limits,
}: {
  formId: string;
  schema: FormSchemaV1;
  initial: FlowInput;
  saved: boolean;
  onEarlierVersion: number;
  members: Member[];
  allowed: boolean;
  limits: { steps: number | null; approvers: number | null };
}) {
  const [flow, setFlow] = useState<FlowInput>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const earlier = onEarlierVersion;
  const router = useRouter();
  const showStatus = useLiveStatus("approvals");
  const set = (patch: Partial<FlowInput>) => {
    setFlow((f) => ({ ...f, ...patch }));
    setMessage(null);
  };
  const setStep = (i: number, patch: Partial<StepInput>) =>
    set({ steps: flow.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  // Recall in a title reads as [Question], not its token (retest N-1).
  const choices = useMemo(
    () =>
      choiceQuestions(schema).map((q) => ({
        ...q,
        label: readableRecall(q.label, schema.questions),
      })),
    [schema],
  );
  const answerQuestions = schema.questions.filter(
    (q) => !["statement", "welcome_screen", "section_header", "divider"].includes(q.type),
  );

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/forms/${formId}/approvals`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(flow),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        newVersion?: boolean;
      };
      if (!res.ok || !data.ok) {
        setMessage({ ok: false, text: data.message ?? "That didn't save. Try again." });
        return;
      }
      setMessage({
        ok: true,
        text: data.newVersion
          ? "Saved. Responses already in review keep the steps they started with."
          : "Saved",
      });
      // The menu beside this says so at once (round-four retest).
      showStatus(flow.enabled);
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "That didn't save. Check your connection." });
    } finally {
      setBusy(false);
    }
  }

  const stepLimit = limits.steps;
  const canAddStep = stepLimit === null || flow.steps.length < stepLimit;

  return (
    <div className="flex flex-col gap-4" data-testid="approval-flow">
      {earlier > 0 && (
        <p
          role="status"
          className="rounded-md border border-[var(--chip-draft-fg)] bg-[var(--chip-draft-bg)] px-3 py-2 text-sm"
        >
          {earlier} {earlier === 1 ? "response is" : "responses are"} using the earlier
          version of this flow.
        </p>
      )}
      <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch
            checked={flow.enabled}
            disabled={!allowed && !flow.enabled}
            onCheckedChange={(enabled) => set({ enabled })}
            aria-label="Approvals on this form"
          />
          Approvals on this form
        </label>
        <div className="flex items-center gap-2">
          {message && (
            <span
              role={message.ok ? "status" : "alert"}
              className={
                message.ok ? "text-muted-foreground text-sm" : "text-destructive text-sm"
              }
            >
              {message.text}
            </span>
          )}
          <Button onClick={save} disabled={busy || (!allowed && !saved)}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
      {!allowed && <PlanLockNote feature="approvals" />}

      {/* A plan without approvals can't edit the flow (HF-110). */}
      <fieldset disabled={!allowed} className="contents">
        <div className="bg-card flex flex-col gap-2 rounded-lg border p-3">
          <Label htmlFor="appr-start">Start when</Label>
          <Select
            value={flow.startWhen}
            onValueChange={(v) => set({ startWhen: v as FlowInput["startWhen"] })}
          >
            <SelectTrigger id="appr-start" className="w-full sm:w-80">
              <SelectValue>{START_LABEL[flow.startWhen]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {Object.entries(START_LABEL).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {flow.startWhen === "matching" && (
            <ConditionEditor
              schema={schema}
              value={flow.startFilter ?? undefined}
              onChange={(startFilter) => set({ startFilter: startFilter ?? null })}
              label="Only when"
            />
          )}
          <p className="text-muted-foreground text-xs">
            Steps run one after the other. One rejection always rejects.
          </p>
        </div>

        <ol className="flex flex-col gap-3">
          {flow.steps.map((step, i) => (
            <li
              key={i}
              className="bg-card flex flex-col gap-3 rounded-lg border p-3"
              data-testid="approval-step"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-foreground text-background grid size-6 place-items-center rounded-full text-xs font-bold">
                  {i + 1}
                </span>
                <Input
                  aria-label={`Step ${i + 1} name`}
                  value={step.name}
                  maxLength={60}
                  onChange={(e) => setStep(i, { name: e.target.value })}
                  className="h-9 w-48"
                />
                <Select
                  value={step.mode}
                  onValueChange={(v) => setStep(i, { mode: v as StepInput["mode"] })}
                >
                  <SelectTrigger
                    aria-label={`Step ${i + 1} decides`}
                    className="h-9 w-48"
                  >
                    <SelectValue>
                      {step.mode === "all" ? "Everyone approves" : "Any one approves"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any one approves</SelectItem>
                    <SelectItem value="all">Everyone approves</SelectItem>
                  </SelectContent>
                </Select>
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Move up"
                    disabled={i === 0}
                    onClick={() => {
                      const steps = [...flow.steps];
                      [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
                      set({ steps });
                    }}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Move down"
                    disabled={i === flow.steps.length - 1}
                    onClick={() => {
                      const steps = [...flow.steps];
                      [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
                      set({ steps });
                    }}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove step ${i + 1}`}
                    disabled={flow.steps.length === 1}
                    onClick={() => set({ steps: flow.steps.filter((_, j) => j !== i) })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>

              <ConditionEditor
                schema={schema}
                value={step.runWhen ?? undefined}
                onChange={(runWhen) => setStep(i, { runWhen: runWhen ?? null })}
                label="Run this step only when"
              />

              <ApproverList
                step={step}
                members={members}
                choices={choices}
                limit={limits.approvers}
                onChange={(approvers) => setStep(i, { approvers })}
              />

              <div className="flex flex-col gap-1">
                <Label htmlFor={`appr-backup-${i}`}>Backup approver</Label>
                <Input
                  id={`appr-backup-${i}`}
                  type="email"
                  placeholder="Used when nobody else can decide"
                  value={step.backupEmail ?? ""}
                  onChange={(e) =>
                    setStep(i, { backupEmail: e.target.value.trim() || null })
                  }
                  className="sm:w-80"
                />
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={!canAddStep}
            onClick={() =>
              set({
                steps: [
                  ...flow.steps,
                  { name: `Step ${flow.steps.length + 1}`, mode: "any", approvers: [] },
                ],
              })
            }
          >
            <Plus className="size-4" /> Add step
          </Button>
          <span className="text-muted-foreground text-xs">
            {approvalLimitsLine(stepLimit, limits.approvers, allowed)}
            {allowed && stepLimit !== null && stepLimit < BUSINESS.approval_steps! && (
              <>
                {" "}
                <Link
                  href={upgradeHref("approvals").replace("plan=pro", "plan=business")}
                  className="text-foreground font-semibold underline underline-offset-2"
                >
                  Upgrade
                </Link>
              </>
            )}
          </span>
        </div>

        <div className="bg-card flex flex-col gap-3 rounded-lg border p-3">
          <h2 className="text-sm font-semibold">Flow settings</h2>
          <Toggle
            label="Don't let people approve their own response"
            hint="An approver who gave the response is skipped, and the timeline says why."
            checked={flow.blockSelfApproval}
            onChange={(blockSelfApproval) => set({ blockSelfApproval })}
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor="appr-restart">After “Ask for changes”</Label>
            <Select
              value={flow.restartOnChanges}
              onValueChange={(v) =>
                set({ restartOnChanges: v as FlowInput["restartOnChanges"] })
              }
            >
              <SelectTrigger id="appr-restart" className="sm:w-80">
                <SelectValue>
                  {flow.restartOnChanges === "same_step"
                    ? "Restart at the same step"
                    : "Restart from step 1"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="same_step">Restart at the same step</SelectItem>
                <SelectItem value="first_step">Restart from step 1</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-muted-foreground text-xs">
              Up to {MAX_ROUNDS} rounds
            </span>
          </div>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">Reminders</legend>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              After
              <NumberBox
                label="Hours before the first reminder"
                value={flow.reminderFirstHours}
                min={4}
                max={72}
                onChange={(reminderFirstHours) => set({ reminderFirstHours })}
              />
              hours, then every
              <NumberBox
                label="Hours between reminders"
                value={flow.reminderRepeatHours}
                min={24}
                max={168}
                onChange={(reminderRepeatHours) => set({ reminderRepeatHours })}
              />
              hours, up to
              <NumberBox
                label="Reminders in all"
                value={flow.reminderMax}
                min={0}
                max={5}
                onChange={(reminderMax) => set({ reminderMax })}
              />
              in all
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            If no decision after
            <NumberBox
              label="Days before the timeout"
              value={flow.timeoutDays}
              min={1}
              max={30}
              onChange={(timeoutDays) => set({ timeoutDays })}
            />
            days
            <Select
              value={flow.timeoutAction}
              onValueChange={(v) =>
                set({ timeoutAction: v as FlowInput["timeoutAction"] })
              }
            >
              <SelectTrigger aria-label="What happens then" className="h-9 w-64">
                <SelectValue>{TIMEOUT_LABEL[flow.timeoutAction]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(TIMEOUT_LABEL).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Toggle
            label="Respondent status page"
            hint="A link on the ending page and in status emails."
            checked={flow.statusPage}
            onChange={(statusPage) => set({ statusPage })}
          />
          <Toggle
            label="Show approver names to the respondent"
            hint="Off shows step names only, such as Finance."
            checked={flow.showApproverNames}
            onChange={(showApproverNames) => set({ showApproverNames })}
          />
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Answers in the approvers’ email</span>
            <span className="text-muted-foreground text-xs">
              Up to {MAX_SUMMARY_ANSWERS}; none picked shows the first{" "}
              {MAX_SUMMARY_ANSWERS}. The page shows every answer.
            </span>
            <div className="flex flex-wrap gap-1.5">
              {answerQuestions.map((q) => {
                const on = flow.summaryQuestionIds.includes(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-pressed={on}
                    disabled={
                      !on && flow.summaryQuestionIds.length >= MAX_SUMMARY_ANSWERS
                    }
                    onClick={() =>
                      set({
                        summaryQuestionIds: on
                          ? flow.summaryQuestionIds.filter((x) => x !== q.id)
                          : [...flow.summaryQuestionIds, q.id],
                      })
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-xs disabled:opacity-50 ${on ? "bg-foreground text-background" : ""}`}
                  >
                    {readableRecall(q.label, schema.questions).trim() || "Untitled"}
                  </button>
                );
              })}
            </div>
          </div>
          <EmailWords
            title="Email when changes are asked for"
            value={flow.changesEmail}
            placeholders={{
              subject: "Changes requested: {form}",
              body: "Your response to {form} needs a few changes before it can be approved.",
            }}
            onChange={(changesEmail) => set({ changesEmail })}
          />
          <EmailWords
            title="Email with the final decision"
            value={flow.decisionEmail}
            placeholders={{
              subject: "{status}: {form}",
              body: "Your response to {form} has been {status}.",
            }}
            onChange={(decisionEmail) => set({ decisionEmail })}
          />
          <p className="text-muted-foreground text-xs">
            Approvers get an email with a “Review and decide” button. Opening the link
            never decides anything.
          </p>
        </div>
      </fieldset>
    </div>
  );
}

function NumberBox({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <Input
      aria-label={label}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, Math.round(n))));
      }}
      className="h-9 w-20"
    />
  );
}

function EmailWords({
  title,
  value,
  placeholders,
  onChange,
}: {
  title: string;
  value: { subject?: string; body?: string };
  placeholders: { subject: string; body: string };
  onChange: (v: { subject?: string; body?: string }) => void;
}) {
  return (
    <details className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">{title}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <Input
          aria-label={`${title}: subject`}
          maxLength={200}
          placeholder={placeholders.subject}
          value={value.subject ?? ""}
          onChange={(e) => onChange({ ...value, subject: e.target.value })}
        />
        <textarea
          aria-label={`${title}: message`}
          maxLength={5000}
          rows={3}
          placeholder={placeholders.body}
          value={value.body ?? ""}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
          className="rounded-md border bg-transparent px-3 py-2 text-sm"
        />
        <span className="text-muted-foreground text-xs">
          {"{form}"} is the form’s name; {"{status}"} the decision. Empty uses the words
          shown.
        </span>
      </div>
    </details>
  );
}

function ApproverList({
  step,
  members,
  choices,
  limit,
  onChange,
}: {
  step: StepInput;
  members: Member[];
  choices: FormSchemaV1["questions"];
  limit: number | null;
  onChange: (approvers: Approver[]) => void;
}) {
  const [email, setEmail] = useState("");
  const count = approverCount(step);
  const full = limit !== null && count >= limit;
  const label = (a: Approver) => {
    if (a.kind === "member") {
      const m = members.find((x) => x.id === a.userId);
      return m ? `${m.name} · ${m.email}` : "Someone who left";
    }
    if (a.kind === "email") return a.email;
    const q = choices.find((x) => x.id === a.questionId);
    return `From an answer: ${q?.label.trim() || "a question"}`;
  };
  const used = new Set(
    step.approvers.flatMap((a) => (a.kind === "member" ? [a.userId] : [])),
  );
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Approvers</span>
      <ul className="flex flex-col gap-1.5">
        {step.approvers.map((a, i) => (
          <li
            key={i}
            className="flex flex-col gap-1.5 rounded-md border px-2.5 py-1.5 text-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="break-all">{label(a)}</span>
              <button
                type="button"
                aria-label={`Remove ${label(a)}`}
                onClick={() => onChange(step.approvers.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </button>
            </div>
            {a.kind === "from_answer" && (
              <AnswerMap
                approver={a}
                question={choices.find((q) => q.id === a.questionId)}
                onChange={(next) =>
                  onChange(step.approvers.map((x, j) => (j === i ? next : x)))
                }
              />
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value=""
          onValueChange={(v) => {
            if (v.startsWith("q:")) {
              onChange([
                ...step.approvers,
                { kind: "from_answer", questionId: v.slice(2), map: {} },
              ]);
            } else if (v) {
              onChange([...step.approvers, { kind: "member", userId: v }]);
            }
          }}
          disabled={full}
        >
          <SelectTrigger aria-label="Add approver" className="h-9 w-56">
            <SelectValue placeholder="Add approver" />
          </SelectTrigger>
          <SelectContent>
            {members
              .filter((m) => !used.has(m.id))
              .map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            {choices.map((q) => (
              <SelectItem key={q.id} value={`q:${q.id}`}>
                From an answer: {q.label.trim() || "Untitled"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = email.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || full) return;
            onChange([...step.approvers, { kind: "email", email: value }]);
            setEmail("");
          }}
        >
          <Input
            aria-label="Approver email"
            type="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-9 w-56"
            disabled={full}
          />
          <Button type="submit" variant="outline" size="sm" disabled={full}>
            Add
          </Button>
        </form>
      </div>
      {/* A plan without approvals has a limit of 0: the lock note says
          so, not "0 of 0" (round-two retest). */}
      {limit !== null && limit > 0 && (
        <span className="text-muted-foreground text-xs">
          {count} of {limit} approvers
        </span>
      )}
    </div>
  );
}

function AnswerMap({
  approver,
  question,
  onChange,
}: {
  approver: Extract<Approver, { kind: "from_answer" }>;
  question: FormSchemaV1["questions"][number] | undefined;
  onChange: (next: Approver) => void;
}) {
  const options =
    question && "options" in question.settings && Array.isArray(question.settings.options)
      ? (question.settings.options as { id: string; label: string }[])
      : [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-1.5">
      {options.map((o) => (
        <div key={o.id} className="contents">
          <span className="truncate text-xs">{o.label}</span>
          <Input
            aria-label={`Approver for ${o.label}`}
            type="email"
            placeholder="Backup approver"
            value={approver.map[o.label] ?? ""}
            onChange={(e) => {
              const map = { ...approver.map };
              const v = e.target.value.trim().toLowerCase();
              if (v) map[o.label] = v;
              else delete map[o.label];
              onChange({ ...approver, map });
            }}
            className="h-8"
          />
        </div>
      ))}
    </div>
  );
}
