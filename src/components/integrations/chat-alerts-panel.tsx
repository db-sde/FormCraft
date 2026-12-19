"use client";

import { useState, useTransition } from "react";
import { Send, Trash2 } from "lucide-react";
import {
  deleteWebhookEndpointAction,
  sendTestDeliveryAction,
  setWebhookEnabledAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import { saveChatAlertAction } from "@/app/(form)/forms/[id]/(sections)/integrations/chat-alert-actions";
import type { WebhookEndpoint } from "@/domains/webhooks/queries";
import {
  CHAT_LABEL,
  MAX_ALERT_QUESTIONS,
  MAX_ALERTS_PER_FORM,
  type AlertConfig,
  type ChatKind,
} from "@/domains/webhooks/chat-alerts";
import type { Condition } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { cn } from "cn";

type Question = { id: string; number: number; label: string };

const MARK: Record<ChatKind, { initials: string; color: string }> = {
  teams: { initials: "MT", color: "#4b53bc" },
  discord: { initials: "DC", color: "#5865f2" },
};

const TEAMS_HELP =
  "https://support.microsoft.com/office/create-incoming-webhooks-with-workflows-for-microsoft-teams-8ae491c7-0394-4861-ba59-055e33f75498";
const DISCORD_HELP = "https://support.discord.com/hc/articles/228383668";

function Mark({ kind }: { kind: ChatKind }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-sm text-[11px] font-bold text-white"
      style={{ background: MARK[kind].color }}
    >
      {MARK[kind].initials}
    </span>
  );
}

function QuestionPicker({
  questions,
  value,
  onChange,
}: {
  questions: Question[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-[13px] font-semibold">
        What to include{" "}
        <span className="text-muted-foreground font-normal">
          (none picked: name, phone, email and the next answers; up to{" "}
          {MAX_ALERT_QUESTIONS})
        </span>
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {questions.map((q) => {
          const on = value.includes(q.id);
          return (
            <button
              key={q.id}
              type="button"
              title={q.label}
              aria-pressed={on}
              disabled={!on && value.length >= MAX_ALERT_QUESTIONS}
              onClick={() =>
                onChange(on ? value.filter((id) => id !== q.id) : [...value, q.id])
              }
              className={cn(
                "fc-focus rounded-full border px-2.5 py-1 text-[12.5px] font-semibold",
                on
                  ? "border-ink bg-primary text-primary-foreground"
                  : "border-input hover:bg-hover-wash disabled:opacity-40",
              )}
            >
              {q.number} ·{" "}
              {q.label.length > 28 ? `${q.label.slice(0, 27).trimEnd()}…` : q.label}
            </button>
          );
        })}
      </div>
      <span className="text-muted-foreground text-xs">
        Long answers are cut at 200 characters. Files, signatures and payments are never
        sent.
      </span>
    </fieldset>
  );
}

type Draft = {
  kind: ChatKind;
  url: string;
  name: string;
  questionIds: string[];
  includeLink: boolean;
  condition: Condition | null;
  quiet: boolean;
  start: string;
  end: string;
  timeZone: string;
};

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

function draftFrom(kind: ChatKind, alert?: AlertConfig): Draft {
  return {
    kind,
    url: "",
    name: alert?.name ?? "",
    questionIds: alert?.questionIds ?? [],
    includeLink: alert?.includeLink ?? true,
    condition: alert?.condition ?? null,
    quiet: Boolean(alert?.quietHours),
    start: alert?.quietHours?.start ?? "22:00",
    end: alert?.quietHours?.end ?? "07:00",
    timeZone: alert?.quietHours?.timeZone ?? browserZone(),
  };
}

function AlertEditor({
  formId,
  endpointId,
  initial,
  questions,
  schema,
  onDone,
}: {
  formId: string;
  endpointId: string | null;
  initial: Draft;
  questions: Question[];
  schema: FormSchemaV1 | null;
  onDone: () => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [pending, start] = useTransition();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setD((x) => ({ ...x, [key]: value }));
  const label = CHAT_LABEL[d.kind];
  const id = `alert-${endpointId ?? "new"}`;
  return (
    <form
      className="bg-background flex flex-col gap-3.5 rounded-sm p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveChatAlertAction(formId, endpointId, {
            kind: d.kind,
            url: d.url,
            name: d.name,
            questionIds: d.questionIds,
            includeLink: d.includeLink,
            condition: d.condition,
            quietHours: d.quiet
              ? { start: d.start, end: d.end, timeZone: d.timeZone }
              : null,
          });
          if (result.ok) {
            toast.success(
              endpointId ? "Saved." : `${label} added. Send a test to check it.`,
            );
            onDone();
          } else toast.error(result.message);
        });
      }}
    >
      {!endpointId && (
        <div className="flex gap-1.5" role="radiogroup" aria-label="Where to">
          {(["teams", "discord"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={d.kind === k}
              onClick={() => set("kind", k)}
              className={cn(
                "fc-focus flex items-center gap-2 rounded-sm border px-3 py-1.5 text-[13px] font-semibold",
                d.kind === k ? "border-ink bg-card" : "border-input opacity-70",
              )}
            >
              <Mark kind={k} /> {CHAT_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      {d.kind === "teams" ? (
        <ol className="text-muted-foreground list-decimal pl-5 text-[13px] leading-relaxed">
          <li>In Teams, open the channel and choose ••• → Workflows.</li>
          <li>Pick “Post to a channel when a webhook request is received”.</li>
          <li>Name it, choose the team and channel, then Add workflow.</li>
          <li>
            Copy the link it shows and paste it here.{" "}
            <a href={TEAMS_HELP} target="_blank" rel="noreferrer" className="underline">
              Microsoft&apos;s help
            </a>
          </li>
        </ol>
      ) : (
        <p className="text-muted-foreground text-[13px]">
          In Discord, open Server settings → Integrations → Webhooks → New webhook, pick
          the channel and copy its URL.{" "}
          <a href={DISCORD_HELP} target="_blank" rel="noreferrer" className="underline">
            Discord&apos;s help
          </a>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-url`}>
            {d.kind === "teams" ? "Teams workflow link" : "Discord webhook link"}
          </Label>
          <Input
            id={`${id}-url`}
            value={d.url}
            autoComplete="off"
            placeholder={
              endpointId
                ? "Leave empty to keep the saved link"
                : d.kind === "teams"
                  ? "https://….logic.azure.com/workflows/…"
                  : "https://discord.com/api/webhooks/…"
            }
            onChange={(e) => set("url", e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Name (optional)</Label>
          <Input
            id={`${id}-name`}
            value={d.name}
            maxLength={80}
            placeholder="Sales leads channel"
            onChange={(e) => set("name", e.target.value)}
          />
        </div>
      </div>
      {questions.length > 0 && (
        <QuestionPicker
          questions={questions}
          value={d.questionIds}
          onChange={(v) => set("questionIds", v)}
        />
      )}
      {schema && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">Only alert me when</span>
          <ConditionEditor
            schema={schema}
            value={d.condition ?? undefined}
            onChange={(c) => set("condition", c ?? null)}
            label="Only alert me when"
          />
          {!d.condition && (
            <span className="text-muted-foreground text-xs">
              Every new response. Other responses still reach Responses and email.
            </span>
          )}
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={d.includeLink}
          onCheckedChange={(v) => set("includeLink", v)}
          aria-label="Include a link to the response"
        />
        Include a link to the response (opens in Haikuform, sign-in needed)
      </label>
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={d.quiet}
            onCheckedChange={(v) => set("quiet", v)}
            aria-label="Quiet hours"
          />
          Quiet hours
        </label>
        {d.quiet && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Input
              type="time"
              aria-label="Quiet from"
              className="w-[120px]"
              value={d.start}
              onChange={(e) => set("start", e.target.value)}
            />
            to
            <Input
              type="time"
              aria-label="Quiet until"
              className="w-[120px]"
              value={d.end}
              onChange={(e) => set("end", e.target.value)}
            />
            <span className="text-muted-foreground text-xs">
              {d.timeZone}. Alerts in this window are sent as one summary when it ends.
            </span>
          </div>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        Alerts copy the answers you pick into {label}, outside Haikuform.
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending && <ButtonSpinner />}
          {endpointId ? "Save" : `Add ${label}`}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Teams and Discord alerts (P2 spec 3, screen alert-01). */
export function ChatAlertsPanel({
  formId,
  endpoints,
  questions,
  schema,
  canManage,
}: {
  formId: string;
  endpoints: WebhookEndpoint[];
  questions: Question[];
  schema: FormSchemaV1 | null;
  canManage: boolean;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(
    endpoints.length ? null : "new",
  );
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-[13px]">
        Hear about each new response in a Teams or Discord channel. Email and Slack alerts
        are in their own sections.
      </p>
      {endpoints.map((endpoint) => {
        const kind = endpoint.kind as ChatKind;
        const alert = endpoint.alert;
        return (
          <div
            key={endpoint.id}
            className="border-border bg-card flex flex-col gap-3 rounded-lg border p-3.5"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <Mark kind={kind} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">
                  {alert?.name || CHAT_LABEL[kind]}
                </span>
                <span className="text-muted-foreground truncate font-mono text-[12px]">
                  {endpoint.url}
                </span>
              </span>
              {endpoint.pausedAt && (
                <span className="rounded-full bg-[var(--alert-error-bg)] px-2 py-0.5 text-[12px] font-semibold text-[var(--alert-error-fg)]">
                  Paused after failures
                </span>
              )}
              {canManage && (
                <>
                  <Switch
                    aria-label={`Send alerts to ${alert?.name || CHAT_LABEL[kind]}`}
                    checked={endpoint.enabled}
                    onCheckedChange={(on) =>
                      start(() => setWebhookEnabledAction(formId, endpoint.id, on))
                    }
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await sendTestDeliveryAction(endpoint.id);
                        if (r.ok) toast.success(`Test sent to ${CHAT_LABEL[kind]}.`);
                        else
                          toast.error(`${CHAT_LABEL[kind]} didn't accept the test.`, {
                            description: r.error,
                          });
                      })
                    }
                  >
                    <Send /> Send a test
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setEditing(editing === endpoint.id ? null : endpoint.id)
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${alert?.name || CHAT_LABEL[kind]}`}
                    disabled={pending}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Stop sending alerts to this ${CHAT_LABEL[kind]} channel?`,
                          confirmLabel: "Remove",
                          destructive: true,
                        })
                      )
                        start(async () => {
                          const result = await deleteWebhookEndpointAction(
                            formId,
                            endpoint.id,
                          );
                          if (!result.ok)
                            toast.error("Couldn't remove it.", {
                              description: result.message,
                            });
                        });
                    }}
                  >
                    <Trash2 />
                  </Button>
                </>
              )}
            </div>
            {alert && editing !== endpoint.id && (
              <p className="text-muted-foreground text-[12.5px]">
                {alert.condition ? "Only matching responses" : "Every new response"}
                {alert.quietHours
                  ? ` · quiet ${alert.quietHours.start} to ${alert.quietHours.end}`
                  : ""}
                {alert.questionIds.length
                  ? ` · ${alert.questionIds.length} answers`
                  : " · contact answers first"}
              </p>
            )}
            {editing === endpoint.id && (
              <AlertEditor
                formId={formId}
                endpointId={endpoint.id}
                initial={draftFrom(kind, alert)}
                questions={questions}
                schema={schema}
                onDone={() => setEditing(null)}
              />
            )}
          </div>
        );
      })}
      {canManage &&
        (editing === "new" ? (
          <AlertEditor
            formId={formId}
            endpointId={null}
            initial={draftFrom("teams")}
            questions={questions}
            schema={schema}
            onDone={() => setEditing(null)}
          />
        ) : (
          endpoints.length < MAX_ALERTS_PER_FORM && (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => setEditing("new")}
            >
              Add Teams or Discord
            </Button>
          )
        ))}
    </div>
  );
}
