"use client";

import { useState, useTransition } from "react";
import { Info, Sparkles, X } from "lucide-react";
import { cn } from "cn";
import {
  saveChatAgentAction,
  startTestChatAction,
  testChatAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/chat-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { ChatRuntime, type ChatTransport } from "@/components/runtime/chat-runtime";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import {
  ABOUT_MAX,
  AGENT_NAME_MAX,
  AVOID_TOPICS_MAX,
  DEFAULT_CHAT_AGENT,
  LANGUAGE_LABEL,
  LANGUAGE_MODES,
  TONES,
  TONE_LABEL,
  agentInitials,
  estimateCreditsPerChat,
  estimateLine,
  type ChatAgentSettings,
} from "@/domains/chat-forms/settings";
import { toast } from "@/lib/toast";

const SELECT =
  "border-input bg-background fc-focus h-10 w-full rounded-md border px-3 text-sm disabled:opacity-60";

/**
 * Form → Settings → Form style (P3 spec 51, screen chat-01): Classic or
 * Chat with an AI agent, the agent's settings, the credit estimate, and
 * a live preview that runs the real agent in test mode (it uses credits).
 */
export function ChatAgentPanel({
  formId,
  initial,
  unavailable,
  upgrade,
  canManage,
  questions,
  creditsLeft,
  compiled,
}: {
  formId: string;
  initial: ChatAgentSettings | null;
  /** Why chat style can't be chosen at all (an encrypted form, no AI). */
  unavailable: string | null;
  /** The plan doesn't include it (null: it does). */
  upgrade: string | null;
  canManage: boolean;
  /** Questions a respondent answers, for the estimate. */
  questions: number;
  /** Workspace AI credits left this month; null: no limit. */
  creditsLeft: number | null;
  /** The draft, for the live preview; null when it can't be shown. */
  compiled: CompiledFormV1 | null;
}) {
  const [style, setStyle] = useState<"classic" | "chat">(initial ? "chat" : "classic");
  const [s, setS] = useState<ChatAgentSettings>(initial ?? DEFAULT_CHAT_AGENT);
  const [topic, setTopic] = useState("");
  const [capOn, setCapOn] = useState(initial?.monthlyCap != null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [previewKey, setPreviewKey] = useState(0);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const locked = !canManage || upgrade !== null || unavailable !== null;
  const set = <K extends keyof ChatAgentSettings>(key: K, value: ChatAgentSettings[K]) =>
    setS((prev) => ({ ...prev, [key]: value }));

  const perChat = estimateCreditsPerChat(questions, s);
  const settings: ChatAgentSettings = {
    ...s,
    monthlyCap: capOn ? (s.monthlyCap ?? 1000) : null,
  };

  function addTopic() {
    const t = topic.trim().slice(0, 60);
    if (!t || s.avoidTopics.length >= AVOID_TOPICS_MAX || s.avoidTopics.includes(t))
      return;
    set("avoidTopics", [...s.avoidTopics, t]);
    setTopic("");
  }

  function save() {
    setError(null);
    start(async () => {
      const result = await saveChatAgentAction(
        formId,
        style === "chat" ? settings : null,
      );
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
        return;
      }
      toast.success(
        style === "chat"
          ? "Saved. New visitors get the chat straight away."
          : "Saved. The form is classic again.",
      );
    });
  }

  const transport: ChatTransport = {
    async start() {
      const started = await startTestChatAction(formId, settings);
      if (!started.ok) setPreviewNote(started.message);
      return started;
    },
    act(session, action) {
      return testChatAction(formId, session, action);
    },
  };

  return (
    <SettingsSection
      title="Form style"
      description="How respondents see this form. Changes apply to new visitors straight away, without republishing."
      wide
    >
      <div
        className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_400px]"
        data-testid="chat-agent-settings"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <span className="bg-hover-wash rounded-full px-2 py-0.5 text-[11px] font-bold tracking-[0.06em]">
              PRO
            </span>
          </div>
          {(unavailable ?? upgrade) && (
            <p
              data-testid="chat-unavailable"
              className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]"
            >
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {unavailable ?? upgrade}
            </p>
          )}

          <div
            role="radiogroup"
            aria-label="Form style"
            className="grid gap-2 md:grid-cols-2"
          >
            {(
              [
                ["classic", "Classic", "One question at a time, as today"],
                [
                  "chat",
                  "Chat with an AI agent",
                  "The agent asks your questions and fills the same fields",
                ],
              ] as const
            ).map(([value, title, help]) => {
              const disabled = value === "chat" ? locked && style !== "chat" : !canManage;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={style === value}
                  aria-disabled={disabled}
                  disabled={disabled}
                  data-testid={`style-${value}`}
                  onClick={() => setStyle(value)}
                  className={cn(
                    "fc-focus flex min-h-11 items-start gap-3 rounded-md border p-3 text-left",
                    style === value && "border-ink bg-hover-wash",
                    disabled && "cursor-not-allowed opacity-55",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1 size-3.5 shrink-0 rounded-full border-2",
                      style === value ? "border-ink bg-ink" : "border-border",
                    )}
                  />
                  <span>
                    <b className="block text-sm">{title}</b>
                    <span className="text-muted-foreground text-[13px]">{help}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {style === "chat" && (
            <fieldset
              disabled={!canManage || upgrade !== null}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="chat-name">Agent name</Label>
                  <Input
                    id="chat-name"
                    maxLength={AGENT_NAME_MAX}
                    value={s.agentName}
                    onChange={(e) => set("agentName", e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="chat-tone">Tone</Label>
                  <select
                    id="chat-tone"
                    className={SELECT}
                    value={s.tone}
                    onChange={(e) =>
                      set("tone", e.target.value as ChatAgentSettings["tone"])
                    }
                  >
                    {TONES.map((t) => (
                      <option key={t} value={t}>
                        {TONE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="chat-language">Language</Label>
                  <select
                    id="chat-language"
                    className={SELECT}
                    value={s.language}
                    onChange={(e) =>
                      set("language", e.target.value as ChatAgentSettings["language"])
                    }
                  >
                    {LANGUAGE_MODES.map((m) => (
                      <option key={m} value={m}>
                        {LANGUAGE_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="chat-about">About you, for the agent</Label>
                <Textarea
                  id="chat-about"
                  rows={2}
                  maxLength={ABOUT_MAX}
                  placeholder="We're a coaching institute in Pune. Batches start in June."
                  value={s.about}
                  onChange={(e) => set("about", e.target.value)}
                />
                <p className="text-muted-foreground text-xs tabular-nums">
                  {s.about.length} of {ABOUT_MAX} characters
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="chat-topic">Don&apos;t talk about</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {s.avoidTopics.map((t) => (
                    <span
                      key={t}
                      className="border-border flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2.5 text-[13px]"
                    >
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove ${t}`}
                        className="hover:bg-hover-wash rounded-full p-1"
                        onClick={() =>
                          set(
                            "avoidTopics",
                            s.avoidTopics.filter((x) => x !== t),
                          )
                        }
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  {s.avoidTopics.length < AVOID_TOPICS_MAX && (
                    <Input
                      id="chat-topic"
                      className="h-9 w-44"
                      placeholder="Add a topic"
                      value={topic}
                      maxLength={60}
                      onChange={(e) => setTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTopic();
                        }
                      }}
                      onBlur={addTopic}
                    />
                  )}
                </div>
                <p className="text-muted-foreground text-xs">
                  The agent says &ldquo;I can&apos;t help with that here, but the team
                  will get back to you.&rdquo;
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="chat-followups">Follow-up questions</Label>
                  <select
                    id="chat-followups"
                    className={SELECT}
                    value={s.followUps}
                    onChange={(e) => set("followUps", Number(e.target.value))}
                  >
                    {[0, 1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? "None" : `Up to ${n} per question`}
                      </option>
                    ))}
                  </select>
                </div>
                <NumberField
                  id="chat-replies"
                  label="Most replies per chat"
                  min={10}
                  max={80}
                  value={s.maxReplies}
                  onChange={(n) => set("maxReplies", n)}
                />
                <NumberField
                  id="chat-credits"
                  label="Credits per chat"
                  min={5}
                  max={60}
                  value={s.creditsPerChat}
                  onChange={(n) => set("creditsPerChat", n)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="chat-cap">Credits for this form each month</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    id="chat-cap"
                    className={cn(SELECT, "w-40")}
                    value={capOn ? "cap" : "none"}
                    onChange={(e) => setCapOn(e.target.value === "cap")}
                  >
                    <option value="none">No cap</option>
                    <option value="cap">A number</option>
                  </select>
                  {capOn && (
                    <Input
                      aria-label="Monthly credits for this form"
                      type="number"
                      className="w-32"
                      min={1}
                      value={s.monthlyCap ?? 1000}
                      onChange={(e) =>
                        set(
                          "monthlyCap",
                          Math.max(1, Math.round(Number(e.target.value) || 1)),
                        )
                      }
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <Toggle
                  label="Rephrase questions"
                  checked={s.rephrase}
                  onChange={(v) => set("rephrase", v)}
                />
                <Toggle
                  label="Fill several answers from one message"
                  checked={s.multiFill}
                  onChange={(v) => set("multiFill", v)}
                />
                <Toggle
                  label="Check answers before submitting"
                  checked={s.reviewBeforeSubmit}
                  onChange={(v) => set("reviewBeforeSubmit", v)}
                />
                <Toggle
                  label="Let people switch to the classic form"
                  checked
                  disabled
                  note="Always on, for screen-reader users and anyone who'd rather not talk to an AI."
                />
                <Toggle
                  label="Keep chat transcripts"
                  checked={s.keepTranscripts}
                  onChange={(v) => set("keepTranscripts", v)}
                  note="Off: only the values are saved."
                />
              </div>

              <p
                data-testid="chat-estimate"
                className="bg-hover-wash flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]"
              >
                <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span>{estimateLine(perChat, creditsLeft, settings.monthlyCap)}</span>
              </p>
            </fieldset>
          )}

          {error && (
            <p role="alert" className="text-sm font-semibold text-[#b42318]">
              {error}
            </p>
          )}
          {canManage && (
            <div>
              <Button
                onClick={save}
                disabled={pending || (style === "chat" && locked)}
                data-testid="save-chat-style"
              >
                {pending && <ButtonSpinner />}
                Save
              </Button>
            </div>
          )}
        </div>

        {style === "chat" && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <b className="text-sm">Live preview</b>
              <span className="flex-1" />
              <span className="rounded-full bg-[#fdf0d5] px-2 py-0.5 text-[11px] font-bold text-[#7a4a00]">
                Test chat · uses credits
              </span>
            </div>
            {compiled && !locked ? (
              <div className="border-border overflow-hidden rounded-lg border">
                <ChatRuntime
                  key={previewKey}
                  test
                  compiled={compiled}
                  agentName={s.agentName.trim() || "Asha"}
                  initials={agentInitials(s.agentName || "Asha")}
                  transport={transport}
                  onSwitchToClassic={() =>
                    setPreviewNote("Here the respondent would get the classic form.")
                  }
                  onSubmit={async () => ({ ok: true, endingId: "" })}
                  className="h-[540px]"
                />
              </div>
            ) : (
              <p className="text-muted-foreground border-border rounded-lg border p-4 text-sm">
                {locked
                  ? "The preview runs once chat style is available on this form."
                  : "Fix the draft's problems to try the chat."}
              </p>
            )}
            {previewNote && (
              <p role="status" className="text-muted-foreground text-[13px]">
                {previewNote}
              </p>
            )}
            <div>
              <Button
                variant="outline"
                onClick={() => {
                  setPreviewNote(null);
                  setPreviewKey((k) => k + 1);
                }}
              >
                Restart test chat
              </Button>
            </div>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}

function NumberField({
  id,
  label,
  min,
  max,
  value,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(
            Math.min(max, Math.max(min, Math.round(Number(e.target.value) || min))),
          )
        }
      />
      <p className="text-muted-foreground text-xs">
        {min} to {max}
      </p>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
  disabled,
  note,
}: {
  label: string;
  checked: boolean;
  onChange?: (v: boolean) => void;
  disabled?: boolean;
  note?: string;
}) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={(v) => onChange?.(v)}
        aria-label={label}
      />
      <span className="min-w-0">
        <span className="font-semibold">{label}</span>
        {note && <span className="text-muted-foreground block text-xs">{note}</span>}
      </span>
    </label>
  );
}
