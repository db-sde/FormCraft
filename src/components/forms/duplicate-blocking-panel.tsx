"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Info } from "lucide-react";
import { cn } from "cn";
import { setDuplicateBlockingAction } from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import {
  DEFAULT_REPEAT_MESSAGE,
  REPEAT_MESSAGE_MAX,
  REPEAT_WINDOWS,
  REPEAT_WINDOW_LABEL,
  type DuplicateBlocking,
  type RepeatMethod,
  type RepeatWindow,
} from "@/domains/forms/duplicate-blocking";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { RecallInput } from "@/components/builder/pipe-fields";
import type { RecallChoice } from "@/components/builder/recall-menu";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";

const METHODS: { value: RepeatMethod; title: string; hint: string }[] = [
  {
    value: "answer",
    title: "Same answer to a question",
    hint: "The best choice for leads. Works across phones and browsers.",
  },
  {
    value: "browser",
    title: "Same browser",
    hint: "Remembers this device. Private windows and other devices get through.",
  },
  {
    value: "ip",
    title: "Same IP address",
    hint: "Strict. Offices and mobile networks share addresses, so real people can be blocked.",
  },
];

/** How each type is compared, under the question picker. */
const COMPARED: Record<string, string> = {
  email:
    "Compared ignoring capitals and spaces. Dots and +tags count, as some providers treat them as other mailboxes.",
  phone:
    "Compared as +919822012345: spaces, dashes, the country code and a leading 0 are ignored.",
  short_text: "Compared ignoring capitals and extra spaces.",
  url: "Compared ignoring capitals, https://www. and a trailing slash.",
  number: "Compared as numbers: 5 and 5.0 match.",
};

export type MatchOption = {
  id: string;
  label: string;
  type: string;
  /** Why it can't be matched, or null. */
  problem: string | null;
};

export type BlockedSummary = {
  total: number;
  latest: {
    id: string;
    method: RepeatMethod;
    masked: string | null;
    createdAt: string;
  }[];
};

function when(iso: string): string {
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (days < 1 && new Date().getDate() === date.getDate()) return `today ${time}`;
  if (days < 2) return "yesterday";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Duplicate response blocking (P1 spec 8): Settings → Duplicate responses. */
export function DuplicateBlockingPanel({
  formId,
  initial,
  questions,
  recall,
  blocked,
  canManage,
}: {
  formId: string;
  initial: DuplicateBlocking | null;
  questions: MatchOption[];
  recall: RecallChoice[];
  blocked: BlockedSummary;
  canManage: boolean;
}) {
  const matchable = questions.filter((q) => q.problem === null);
  const [on, setOn] = useState(initial !== null);
  const [settings, setSettings] = useState<DuplicateBlocking>(
    initial ?? {
      method: matchable.length > 0 ? "answer" : "browser",
      questionId: matchable[0]?.id,
      window: "all",
    },
  );
  const [pending, start] = useTransition();
  const chosen = questions.find((q) => q.id === settings.questionId);
  const missing = questions.filter((q) => q.problem !== null);

  const save = (next: DuplicateBlocking | null) =>
    start(async () => {
      const result = await setDuplicateBlockingAction(formId, next);
      if (result.ok)
        toast.success(next ? "Saved. It applies straight away." : "Turned off.");
      else toast.error(result.message);
    });

  return (
    <SettingsSection
      title="Duplicate responses"
      description="Stop the same person sending this form twice. Changes apply straight away, without republishing."
      wide
    >
      <div className="flex flex-col gap-5" data-testid="duplicate-blocking">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="dup-on" className="text-[15px] font-bold">
            Block duplicate responses
          </Label>
          <Switch
            id="dup-on"
            checked={on}
            disabled={!canManage || pending}
            onCheckedChange={(checked) => {
              setOn(checked);
              if (!checked && initial) save(null);
            }}
          />
        </div>

        {on && (
          <fieldset disabled={!canManage} className="flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">How to spot a repeat</h3>
              <RadioGroup
                value={settings.method}
                onValueChange={(method) =>
                  setSettings((s) => ({ ...s, method: method as RepeatMethod }))
                }
                className="grid gap-2 lg:grid-cols-3"
              >
                {METHODS.map((m) => (
                  <Label
                    key={m.value}
                    htmlFor={`dup-${m.value}`}
                    className={cn(
                      "flex min-h-11 items-start gap-3 rounded-md border p-3 font-normal",
                      settings.method === m.value && "border-ink bg-hover-wash",
                    )}
                  >
                    <RadioGroupItem
                      id={`dup-${m.value}`}
                      value={m.value}
                      className="mt-0.5"
                    />
                    <span className="flex flex-col">
                      <span className="font-semibold">{m.title}</span>
                      <span className="text-muted-foreground text-[13px]">{m.hint}</span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </section>

            <div className="grid gap-4 md:grid-cols-2">
              {settings.method === "answer" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dup-question">Question to match</Label>
                  <select
                    id="dup-question"
                    className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                    value={settings.questionId ?? ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        questionId: e.target.value || undefined,
                      }))
                    }
                  >
                    {!chosen && <option value="">Choose a question</option>}
                    {chosen?.problem && (
                      <option value={chosen.id}>
                        {chosen.label} ({chosen.problem.toLowerCase()})
                      </option>
                    )}
                    {matchable.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-muted-foreground text-xs">
                    Required Email, Phone, Short answer, Link or Number questions.
                    {missing.length > 0 &&
                      ` Not listed: ${missing
                        .slice(0, 3)
                        .map((q) => `“${q.label}” (${q.problem!.toLowerCase()})`)
                        .join(
                          ", ",
                        )}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}.`}
                  </p>
                  {chosen?.problem && (
                    <p className="text-xs text-[#6B4E00]" role="alert">
                      “{chosen.label}” can&apos;t be matched now:{" "}
                      {chosen.problem.toLowerCase()}. Pick another question.
                    </p>
                  )}
                  {chosen && !chosen.problem && COMPARED[chosen.type] && (
                    <p className="text-muted-foreground text-xs">
                      {COMPARED[chosen.type]}
                    </p>
                  )}
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dup-window">Look back over</Label>
                <select
                  id="dup-window"
                  className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                  value={settings.window}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, window: e.target.value as RepeatWindow }))
                  }
                >
                  {REPEAT_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {REPEAT_WINDOW_LABEL[w]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dup-message">What they see</Label>
              <RecallInput
                id="dup-message"
                maxLength={REPEAT_MESSAGE_MAX}
                placeholder={DEFAULT_REPEAT_MESSAGE}
                value={settings.message ?? ""}
                recall={recall}
                onValueChange={(message) => setSettings((s) => ({ ...s, message }))}
              />
              <p className="text-muted-foreground text-xs">
                Up to {REPEAT_MESSAGE_MAX} characters. Type @ to add an answer. Shown like
                an ending, in the form&apos;s theme.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="dup-partial" className="font-normal">
                Count partial responses as sent
              </Label>
              <span className="flex items-center gap-3">
                <span className="text-muted-foreground text-xs max-sm:hidden">
                  {settings.countPartial
                    ? "on: a saved partial answer blocks too"
                    : "off: only finished responses block"}
                </span>
                <Switch
                  id="dup-partial"
                  checked={settings.countPartial ?? false}
                  onCheckedChange={(countPartial) =>
                    setSettings((s) => ({ ...s, countPartial }))
                  }
                />
              </span>
            </div>

            <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              Preview never counts, and you and your team can always submit to test.
              Responses you delete stop blocking that person.
            </p>

            <div>
              <Button
                size="sm"
                disabled={
                  pending || (settings.method === "answer" && !settings.questionId)
                }
                onClick={() => save(settings)}
              >
                {pending && <ButtonSpinner />}
                Save
              </Button>
            </div>
          </fieldset>
        )}

        <section
          className="border-border flex flex-col gap-2 border-t pt-4"
          data-testid="blocked-repeats"
        >
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-[0.09em] uppercase">
            Blocked in the last 30 days
          </h3>
          <p className="font-heading text-2xl font-bold">{blocked.total}</p>
          {blocked.latest.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {blocked.latest.slice(0, 5).map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="bg-hover-wash rounded-full px-2.5 py-0.5 font-semibold tabular-nums">
                    {b.masked ?? (b.method === "ip" ? "Same IP address" : "Same browser")}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {when(b.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground text-xs">
            Repeat sends never reach Responses, integrations or your emails. Only the
            masked value and the time are kept, for 30 days.
            {blocked.total > 0 && (
              <>
                {" "}
                <Link
                  href={`/forms/${formId}/responses?blocked=1`}
                  className="text-foreground underline underline-offset-2"
                >
                  See the last 20
                </Link>
              </>
            )}
          </p>
          {initial?.method === "browser" && (
            <p className="rounded-md bg-[#FDF3D7] px-3 py-2 text-[13px] text-[#6B4E00]">
              This replaces <b>One response per browser</b>. Forms that used it now use{" "}
              <b>Same browser</b>, and behave the same.
            </p>
          )}
        </section>
      </div>
    </SettingsSection>
  );
}
