"use client";

import { useState, useTransition } from "react";
import { Copy, ExternalLink } from "lucide-react";
import type { PortalOverview } from "@/domains/portal/manage";
import type { PortalFormInput } from "@/domains/portal/settings";
import {
  savePortalAction,
  signEveryoneOutAction,
} from "@/app/(dashboard)/settings/portal-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { formatDateTime } from "@/lib/time/format";

/**
 * Workspace settings → Respondent portal (P3 spec 31, screen portal-01):
 * the address, name, welcome, help contact and sessions; which forms
 * join, whose each response is, and what it shows.
 */

type FormState = Omit<PortalFormInput, "formId">;

const SELECT =
  "border-input bg-background fc-focus h-9 w-full rounded-md border px-2 text-sm disabled:opacity-60";

export function PortalSettings({
  data,
  canManage,
}: {
  data: PortalOverview;
  canManage: boolean;
  workspaceName: string;
}) {
  const [settings, setSettings] = useState(data.settings);
  /** On as last saved: "Live" only after a successful Save (HF-114). */
  const [liveSaved, setLiveSaved] = useState(data.settings.enabled);
  const [forms, setForms] = useState<Record<string, FormState | null>>(() =>
    Object.fromEntries(data.forms.map((f) => [f.id, f.joined])),
  );
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const editable = canManage && data.entitled;
  const joinedCount = Object.values(forms).filter(Boolean).length;

  const set = <K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));
  const setForm = (id: string, patch: Partial<FormState>) =>
    setForms((f) => ({ ...f, [id]: { ...(f[id] as FormState), ...patch } }));

  function save() {
    setMessage(null);
    start(async () => {
      const result = await savePortalAction({
        settings,
        forms: Object.entries(forms)
          .filter(([, v]) => v)
          .map(([formId, v]) => ({ formId, ...(v as FormState) })),
      });
      if (result.ok) setLiveSaved(settings.enabled);
      setMessage({
        ok: result.ok,
        text: result.message ?? (result.ok ? "Saved." : "That didn't save."),
      });
    });
  }

  return (
    <div className="flex flex-col gap-8" data-testid="portal-settings">
      <SettingsSection
        title="Respondent portal"
        description="Respondents sign in with a code sent to their email and see what they sent you, where it stands and their documents."
      >
        <div className="flex flex-col gap-4">
          {!data.entitled && <PlanLockNote feature="respondent_portal" />}
          {data.closesOn && (
            <p className="text-destructive text-sm">
              Your plan no longer includes the portal. It closes on{" "}
              {formatDateTime(data.closesOn, { timeZone: "UTC", style: "date" })}.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch
              checked={settings.enabled}
              disabled={!editable}
              onCheckedChange={(on) => set("enabled", on)}
              aria-label="Portal on"
            />
            {settings.enabled === liveSaved
              ? liveSaved
                ? "Live"
                : "Off"
              : settings.enabled
                ? "On after you save"
                : "Off after you save"}
          </label>

          <div className="flex flex-col gap-1.5">
            <Label>Portal address</Label>
            <div className="flex flex-wrap items-center gap-2">
              <code
                className="bg-accent rounded px-2 py-1.5 text-[13px] break-all"
                data-testid="portal-address"
              >
                {data.address}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard?.writeText(data.address).catch(() => {});
                  setCopied(true);
                }}
              >
                <Copy className="size-4" /> {copied ? "Copied" : "Copy"}
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={data.address} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" /> Open
                </a>
              </Button>
            </div>
            <p className="text-muted-foreground text-[13px]">
              {data.onCustomDomain
                ? `Uses your custom domain. Without one it would be ${data.fallbackAddress.replace(/^https?:\/\//, "")}`
                : data.domainWaiting
                  ? `${data.domainWaiting} is verified, but custom domains aren't switched on for this site yet, so the portal uses this address for now.`
                  : "Connect a custom domain in Domains to use your own address."}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portal-name">Portal name</Label>
              <Input
                id="portal-name"
                value={settings.name}
                maxLength={60}
                disabled={!editable}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portal-session">Sign-in session</Label>
              <select
                id="portal-session"
                className={SELECT}
                disabled={!editable}
                value={settings.sessionDays}
                onChange={(e) => set("sessionDays", Number(e.target.value) as 1 | 7 | 30)}
              >
                <option value={1}>1 day</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portal-help">Help contact</Label>
              <Input
                id="portal-help"
                type="email"
                value={settings.helpEmail ?? ""}
                disabled={!editable}
                onChange={(e) => set("helpEmail", e.target.value || null)}
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <Switch
                checked={settings.sharedComputers}
                disabled={!editable}
                onCheckedChange={(on) => set("sharedComputers", on)}
                aria-label="Shared computers"
              />
              Shared computers (24 h idle limit)
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="portal-welcome">Welcome text</Label>
            <Textarea
              id="portal-welcome"
              rows={2}
              maxLength={300}
              value={settings.welcome ?? ""}
              disabled={!editable}
              onChange={(e) => set("welcome", e.target.value || null)}
            />
          </div>
          <p className="text-muted-foreground text-[13px]">
            Branding comes from your workspace&apos;s email branding (or white-label).
            Status names come from approvals.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Forms in the portal"
        description={`${joinedCount} of ${data.forms.length}. Only ticked forms show in the portal.`}
        wide
      >
        <ul
          className="flex flex-col divide-y rounded-md border"
          data-testid="portal-forms"
        >
          {data.forms.map((f) => {
            const state = forms[f.id];
            return (
              <li
                key={f.id}
                className="flex flex-col gap-2 p-3"
                data-testid="portal-form"
              >
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    aria-label={`${f.title} in the portal`}
                    disabled={!editable || Boolean(f.problem)}
                    checked={Boolean(state)}
                    onChange={(e) =>
                      setForms((all) => ({
                        ...all,
                        [f.id]: e.target.checked ? f.defaults : null,
                      }))
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{f.title}</span>
                    <span className="text-muted-foreground block text-[13px]">
                      {f.problem ??
                        `${f.responses.toLocaleString("en-IN")} responses${f.approvals ? " · approvals on" : ""}${state ? "" : " · not in the portal"}`}
                    </span>
                  </span>
                </label>
                {state && (
                  <div className="grid gap-2 pl-6 sm:grid-cols-[220px_minmax(0,1fr)]">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`who-${f.id}`} className="text-[13px]">
                        Who the response belongs to
                      </Label>
                      <select
                        id={`who-${f.id}`}
                        className={SELECT}
                        disabled={!editable}
                        value={state.identityQuestionId}
                        onChange={(e) =>
                          setForm(f.id, { identityQuestionId: e.target.value })
                        }
                      >
                        {f.emailQuestions.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[13px] font-medium">Shows</span>
                      <div className="flex flex-wrap gap-3 text-[13px]">
                        {(
                          [
                            ["showAnswers", "Answers"],
                            ["showStatus", "Status"],
                            ["showDocuments", "Documents"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              disabled={!editable}
                              checked={state[key]}
                              onChange={(e) => setForm(f.id, { [key]: e.target.checked })}
                            />
                            {label}
                          </label>
                        ))}
                        <span className="text-muted-foreground">
                          Edits: follows the form
                        </span>
                      </div>
                      {state.showAnswers && (
                        <details className="text-[13px]">
                          <summary className="cursor-pointer">
                            Answers to hide ({state.hiddenQuestionIds.length})
                          </summary>
                          <div className="mt-1 flex flex-col gap-1">
                            {f.questions.map((q) => (
                              <label key={q.id} className="flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  disabled={!editable}
                                  checked={state.hiddenQuestionIds.includes(q.id)}
                                  onChange={(e) =>
                                    setForm(f.id, {
                                      hiddenQuestionIds: e.target.checked
                                        ? [...state.hiddenQuestionIds, q.id]
                                        : state.hiddenQuestionIds.filter(
                                            (x) => x !== q.id,
                                          ),
                                    })
                                  }
                                />
                                {q.label}
                              </label>
                            ))}
                            <span className="text-muted-foreground">
                              Hidden fields, calculations and scores never show.
                            </span>
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
          {data.forms.length === 0 && (
            <li className="text-muted-foreground p-3 text-sm">No forms yet.</li>
          )}
        </ul>
        <p className="mt-2 rounded-md bg-[#fff6d6] px-3 py-2 text-[13px]">
          Responses show to whoever controls the email typed in them. Use lead checks to
          catch typos.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <Button type="button" disabled={!editable || pending} onClick={save}>
            {pending ? "Saving…" : "Save"}
          </Button>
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
        </div>
      </SettingsSection>

      <SettingsSection title="Sessions" last>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">
            <span className="font-bold" data-testid="portal-sessions">
              {data.activeSessions}
            </span>{" "}
            signed in now
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={!editable || pending}
            onClick={() =>
              start(async () => {
                const result = await signEveryoneOutAction();
                setMessage({ ok: result.ok, text: result.message ?? "" });
              })
            }
          >
            Sign everyone out
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}
