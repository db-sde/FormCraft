"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import {
  CodeField,
  ConfirmDialog,
  Field,
  ReasonField,
  codeReady,
} from "@/components/admin/confirm-dialog";
import {
  Card,
  DangerRow,
  DangerZone,
  buttonClass,
  inputClass,
  labelClass,
} from "@/components/admin/ui";
import { pauseAiAction, requestAiChangeAction } from "../../actions";
import { FEATURE_LABEL } from "./labels";
import { cn } from "cn";

/** A row of mutually exclusive choices, as radio buttons styled as pills. */
function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className={cn(labelClass, "mb-1")}>{legend}</legend>
      <span className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label
            key={v}
            className={cn(
              "flex min-h-11 cursor-pointer items-center rounded-[12px] border px-4 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#17181C]",
              value === v
                ? "border-[#17181C] bg-[#17181C] text-white"
                : "border-[#C9C6BF] bg-white",
            )}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

type Current = {
  feature: string;
  enabled: boolean;
  model: string | null;
  max_tokens: number | null;
  daily_ceiling_usd: number | null;
};

/**
 * Ask for an AI settings change (admin handoff §6 AI): every field says
 * "No change" until you pick something, and caps are an explicit choice
 * between no cap and a number. Someone else approves it on Approvals.
 */
export function AiChangeForm({
  models,
  settings,
}: {
  models: string[];
  settings: Current[];
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [feature, setFeature] = useState("*");
  const [enabled, setEnabled] = useState<"keep" | "on" | "off">("keep");
  const [model, setModel] = useState("keep");
  const [tokensMode, setTokensMode] = useState<"keep" | "none" | "number">("keep");
  const [maxTokens, setMaxTokens] = useState("");
  const [ceilingMode, setCeilingMode] = useState<"keep" | "number">("keep");
  const [ceiling, setCeiling] = useState("");
  const [reason, setReason] = useState("");
  const platform = feature === "*";
  const now = settings.find((s) => s.feature === feature);

  const tokensN = Number(maxTokens);
  const tokensError =
    tokensMode === "number" &&
    maxTokens !== "" &&
    (!Number.isInteger(tokensN) || tokensN < 256 || tokensN > 32000)
      ? "Use a whole number from 256 to 32,000."
      : null;
  const ceilingN = Number(ceiling);
  const ceilingError =
    ceilingMode === "number" &&
    ceiling !== "" &&
    (!Number.isFinite(ceilingN) || ceilingN < 1 || ceilingN > 100_000)
      ? "Use an amount from $1 to $100,000."
      : null;
  const anything =
    enabled !== "keep" ||
    model !== "keep" ||
    tokensMode === "none" ||
    (tokensMode === "number" && maxTokens !== "") ||
    (platform && ceilingMode === "number" && ceiling !== "");
  const ready =
    anything &&
    !tokensError &&
    !ceilingError &&
    !(tokensMode === "number" && maxTokens === "") &&
    !(platform && ceilingMode === "number" && ceiling === "") &&
    reason.trim().length >= 5;

  // Something to throw away: Discard stays off until then (retest N-14).
  const touched =
    tokensMode !== "keep" || ceilingMode !== "keep" || anything || reason !== "";

  function reset() {
    setEnabled("keep");
    setModel("keep");
    setTokensMode("keep");
    setMaxTokens("");
    setCeilingMode("keep");
    setCeiling("");
    setReason("");
  }

  return (
    <Card as="section" aria-labelledby="ai-change" className="flex flex-col gap-5 p-5">
      <div className="flex flex-col gap-1">
        <h2 id="ai-change" className="text-lg font-bold">
          Ask for a change
        </h2>
        <p className="text-sm text-[#5E626B]">
          Everything stays as it is unless you pick something. A second person approves
          it.
        </p>
      </div>
      <Field label="Setting for">
        {(props) => (
          <select
            {...props}
            value={feature}
            onChange={(e) => {
              setFeature(e.target.value);
              setModel("keep");
              setCeilingMode("keep");
            }}
            className={cn(inputClass, "max-w-[360px]")}
          >
            {Object.entries(FEATURE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Choice
        legend={`On or off${now ? ` (now ${now.enabled ? "on" : "off"})` : ""}`}
        name="ai-enabled"
        value={enabled}
        onChange={setEnabled}
        options={[
          ["keep", "No change"],
          ["on", "On"],
          ["off", "Off"],
        ]}
      />
      <Field
        label={`${platform ? "Default model" : "Model"}${now ? ` (now ${now.model ?? "the platform default"})` : ""}`}
      >
        {(props) => (
          <select
            {...props}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className={cn(inputClass, "max-w-[360px]")}
          >
            <option value="keep">No change</option>
            {!platform && <option value="default">Use the platform default</option>}
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex flex-col gap-2">
        <Choice
          legend={`Longest reply${now ? ` (now ${now.max_tokens === null ? "no cap" : `${now.max_tokens.toLocaleString("en-US")} tokens`})` : ""}`}
          name="ai-tokens"
          value={tokensMode}
          onChange={setTokensMode}
          options={[
            ["keep", "No change"],
            ["none", "No cap"],
            ["number", "Set a cap"],
          ]}
        />
        {tokensMode === "number" && (
          <Field label="Tokens" hint="From 256 to 32,000." error={tokensError}>
            {(props) => (
              <input
                {...props}
                inputMode="numeric"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value.replace(/[^\d]/g, ""))}
                className={cn(inputClass, "max-w-[180px] tabular-nums")}
              />
            )}
          </Field>
        )}
      </div>
      {platform && (
        <div className="flex flex-col gap-2">
          <Choice
            legend={`Daily spending cap${now?.daily_ceiling_usd != null ? ` (now $${Number(now.daily_ceiling_usd).toLocaleString("en-US")} a day)` : ""}`}
            name="ai-ceiling"
            value={ceilingMode}
            onChange={setCeilingMode}
            options={[
              ["keep", "No change"],
              ["number", "New cap"],
            ]}
          />
          {ceilingMode === "number" && (
            <Field
              label="US dollars a day"
              hint="From $1 to $100,000. When reached, AI pauses until midnight UTC."
              error={ceilingError}
            >
              {(props) => (
                <input
                  {...props}
                  inputMode="decimal"
                  value={ceiling}
                  onChange={(e) => setCeiling(e.target.value.replace(/[^\d.]/g, ""))}
                  className={cn(inputClass, "max-w-[180px] tabular-nums")}
                />
              )}
            </Field>
          )}
        </div>
      )}
      <ReasonField value={reason} onChange={setReason} />
      <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#E6E3DD] pt-4">
        <button
          type="button"
          className={buttonClass()}
          disabled={pending || !touched}
          onClick={reset}
        >
          Discard
        </button>
        <button
          type="button"
          className={buttonClass("primary")}
          disabled={!ready || pending}
          title={!anything ? "Pick a change first" : undefined}
          onClick={() =>
            start(async () => {
              const result = await requestAiChangeAction({
                feature,
                enabled,
                model,
                maxTokens:
                  tokensMode === "none"
                    ? "none"
                    : tokensMode === "number"
                      ? maxTokens
                      : "",
                ceilingUsd: platform && ceilingMode === "number" ? ceiling : "",
                reason: reason.trim(),
              });
              if (result.ok) {
                reset();
                refreshThen("Sent for approval. Someone else approves it on Approvals.");
              } else showStaffError(result);
            })
          }
        >
          {pending ? "Sending…" : "Send for approval"}
        </button>
      </div>
    </Card>
  );
}

/** Pause AI for everyone (admin handoff §6 AI): in a danger zone, behind
 * a dialog with a reason and the authenticator code. Turning it back on
 * needs an approved request. */
export function PauseAi() {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  function close() {
    setOpen(false);
    setReason("");
    setCode("");
    setError(null);
  }
  return (
    <>
      <DangerZone
        title="Danger zone"
        intro="For an incident or runaway spend. Owners are told at once."
      >
        <DangerRow
          title="Pause AI for every customer"
          body="Every AI feature stops at once. Turning it back on needs a request someone else approves."
          action={
            <button
              type="button"
              className={buttonClass("danger-solid")}
              onClick={() => setOpen(true)}
            >
              Pause AI…
            </button>
          }
        />
      </DangerZone>
      {open && (
        <ConfirmDialog
          open
          danger
          onOpenChange={(next) => !next && close()}
          eyebrow="Takes effect now"
          title="Pause AI for every customer?"
          description="Form writing, editing, reviews, summaries and follow-up questions all stop until an approved request turns AI back on."
          confirmLabel={pending ? "Checking…" : "Pause AI"}
          pending={pending}
          disabled={reason.trim().length < 5 || !codeReady(code)}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await pauseAiAction({ reason: reason.trim(), code });
              if (result.ok) {
                close();
                refreshThen("AI is paused for every customer.");
              } else if (
                result.why === "session_idle" ||
                result.why === "session_expired"
              )
                showStaffError(result);
              else {
                setCode("");
                setError(result.error);
              }
            })
          }
        >
          <ReasonField value={reason} onChange={setReason} label="Reason (required)" />
          <CodeField value={code} onChange={setCode} />
        </ConfirmDialog>
      )}
    </>
  );
}
