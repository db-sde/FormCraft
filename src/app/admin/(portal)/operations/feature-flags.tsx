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
  Pill,
  SectionTitle,
  buttonClass,
  inputClass,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { setFeatureFlagAction } from "../../actions";
import { FLAG_LABEL, type FeatureFlag } from "@/domains/flag-labels";
import { cn } from "cn";

export type FlagRow = { key: FeatureFlag; enabled: boolean; reason: string | null };
export type OverrideRow = {
  workspace_id: string;
  workspace: string;
  key: FeatureFlag;
  enabled: boolean;
  reason: string | null;
};

/** What turning each switch off does, in the customer's terms. */
const OFF_EFFECT: Record<FeatureFlag, string> = {
  form_archiving:
    "Customers can't archive or restore forms. Forms already archived stay archived.",
  link_preview_seo:
    "Custom link previews and search settings stop applying. Public forms show the default preview.",
  api_free: "API keys on the Free plan stop working. Paid plans aren't affected.",
  font_library: "Library fonts stop loading. Forms show their fallback font.",
  email_templates:
    "Custom email templates aren't used. Emails go out with the default design.",
  checkout: "Customers can't start a subscription or change plan from Billing.",
  custom_code:
    "Custom code stops running on every form and HTML blocks stop showing. Nothing is deleted.",
};

type Change = {
  key: FeatureFlag;
  enabled: boolean | null;
  workspace: { id: string; name: string } | null;
};

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Feature switches (admin handoff §5.6): for emergencies. Every change,
 * on or off, for everyone or one workspace, goes through a dialog that
 * says who it affects and takes a reason and the authenticator code.
 */
export function FeatureFlags({
  flags,
  overrides,
  canChange,
}: {
  flags: FlagRow[];
  overrides: OverrideRow[];
  canChange: boolean;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [change, setChange] = useState<Change | null>(null);
  const [scope, setScope] = useState<"everyone" | "workspace">("everyone");
  const [workspaceId, setWorkspaceId] = useState("");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openFor(next: Change) {
    setChange(next);
    setScope(next.workspace ? "workspace" : "everyone");
    setWorkspaceId(next.workspace?.id ?? "");
    setReason("");
    setCode("");
    setError(null);
  }

  const label = change ? FLAG_LABEL[change.key] : "";
  const clearing = change?.enabled === null;
  const forOne = scope === "workspace";
  const verb = clearing ? "Clear" : change?.enabled ? "Turn on" : "Turn off";
  const title = !change
    ? ""
    : clearing
      ? `Go back to the platform setting for ${label} in ${change.workspace?.name ?? "this workspace"}?`
      : `${verb} ${label.toLowerCase()} for ${forOne ? (change.workspace?.name ?? "one workspace") : "everyone"}?`;
  const workspaceOk = !forOne || UUID.test(workspaceId.trim());

  return (
    <Card as="section" aria-labelledby="feature-switches" className="overflow-hidden">
      <div className="flex flex-col gap-1 px-5 pt-5 pb-3">
        <SectionTitle id="feature-switches">Feature switches</SectionTitle>
        <p className="text-sm text-[#5E626B]">
          For emergencies. Every change asks you to confirm, with a reason and your code.
          It applies within 30 seconds.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className={cn("w-full min-w-[640px] border-collapse", stack.table)}>
          <thead className={stack.head}>
            <tr>
              <th className={th}>Feature</th>
              <th className={th}>State</th>
              <th className={th}>Who it affects</th>
              {canChange && (
                <th className={th}>
                  <span className="sr-only">Action</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className={stack.body}>
            {flags.map((f) => {
              const mine = overrides.filter((o) => o.key === f.key);
              const against = mine.filter((o) => o.enabled !== f.enabled).length;
              const state = against
                ? f.enabled
                  ? "Partly off"
                  : "Partly on"
                : f.enabled
                  ? "On"
                  : "Off";
              return (
                <tr key={f.key} className={stack.row}>
                  <th scope="row" className={cn(td, stack.cell, "text-left font-medium")}>
                    {FLAG_LABEL[f.key]}
                    {f.reason && !f.enabled && (
                      <div className="text-[13px] font-normal [overflow-wrap:anywhere] text-[#5E626B]">
                        {f.reason}
                      </div>
                    )}
                  </th>
                  <td className={cn(td, stack.cell)}>
                    <Pill tone={against ? "warn" : f.enabled ? "good" : "bad"}>
                      {state}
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
                    {f.enabled ? "On for everyone" : "Off for everyone"}
                    {mine.length > 0 &&
                      `, except ${mine.length} ${mine.length === 1 ? "workspace" : "workspaces"}`}
                  </td>
                  {canChange && (
                    <td className={cn(td, stack.cell, stack.full, "text-right")}>
                      <span className="inline-flex flex-wrap justify-end gap-2 max-[820px]:flex max-[820px]:pt-1.5">
                        <button
                          type="button"
                          className={cn(
                            buttonClass(f.enabled ? "danger" : "secondary", "sm"),
                            "max-[820px]:min-h-11 max-[820px]:w-full max-[820px]:text-sm",
                          )}
                          onClick={() =>
                            openFor({ key: f.key, enabled: !f.enabled, workspace: null })
                          }
                        >
                          {f.enabled ? "Turn off…" : "Turn on…"}
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {overrides.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-[#E6E3DD] p-5">
          <h3 className="text-sm font-bold">Set for one workspace</h3>
          <ul className="flex flex-col text-sm">
            {overrides.map((o) => (
              <li
                key={`${o.workspace_id}-${o.key}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#E6E3DD] py-2 last:border-b-0"
              >
                <b>{o.workspace}</b>
                <span>
                  {FLAG_LABEL[o.key]}: {o.enabled ? "on" : "off"}
                </span>
                {o.reason && (
                  <span className="text-[13px] [overflow-wrap:anywhere] text-[#5E626B]">
                    “{o.reason}”
                  </span>
                )}
                {canChange && (
                  <button
                    type="button"
                    className={cn(buttonClass("ghost", "sm"), "ml-auto")}
                    onClick={() =>
                      openFor({
                        key: o.key,
                        enabled: null,
                        workspace: { id: o.workspace_id, name: o.workspace },
                      })
                    }
                  >
                    Clear…
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {change && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && setChange(null)}
          danger={change.enabled === false && !forOne}
          eyebrow="Feature switch"
          title={title}
          description={
            clearing
              ? "This workspace follows the platform setting again."
              : change.enabled === false
                ? `${OFF_EFFECT[change.key]} ${forOne ? "Only this workspace is affected." : "This affects every workspace."}`
                : `${label} works again ${forOne ? "for this workspace" : "for everyone"}.`
          }
          confirmLabel={
            pending
              ? "Checking…"
              : clearing
                ? "Clear"
                : `${verb} for ${forOne ? "this workspace" : "everyone"}`
          }
          pending={pending}
          disabled={!codeReady(code) || reason.trim().length < 5 || !workspaceOk}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await setFeatureFlagAction({
                key: change.key,
                enabled: change.enabled,
                workspaceId: forOne ? workspaceId.trim() : null,
                reason: reason.trim(),
                code,
              });
              if (result.ok) {
                setChange(null);
                refreshThen("Switch changed. It applies within 30 seconds.");
              } else if (
                result.why === "session_idle" ||
                result.why === "session_expired"
              ) {
                showStaffError(result);
              } else {
                setCode("");
                setError(result.error);
              }
            })
          }
        >
          {!clearing && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-bold">
                Who should it apply to
              </legend>
              <span className="flex flex-wrap gap-2">
                {(["everyone", "workspace"] as const).map((s) => (
                  <label
                    key={s}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2 rounded-[12px] border px-4 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#17181C]",
                      scope === s
                        ? "border-[#17181C] bg-[#17181C] text-white"
                        : "border-[#C9C6BF]",
                    )}
                  >
                    <input
                      type="radio"
                      name="flag-scope"
                      value={s}
                      checked={scope === s}
                      onChange={() => setScope(s)}
                      className="sr-only"
                    />
                    {s === "everyone" ? "Everyone" : "One workspace"}
                  </label>
                ))}
              </span>
              {forOne && !change.workspace && (
                <Field
                  label="Workspace id"
                  hint="Copy it from the customer's page."
                  error={
                    workspaceId && !workspaceOk ? "That isn't a workspace id." : null
                  }
                >
                  {(props) => (
                    <input
                      {...props}
                      value={workspaceId}
                      onChange={(e) => setWorkspaceId(e.target.value)}
                      className={cn(inputClass, "font-mono text-[13px]")}
                    />
                  )}
                </Field>
              )}
            </fieldset>
          )}
          <ReasonField value={reason} onChange={setReason} label="Reason (required)" />
          <CodeField value={code} onChange={setCode} />
        </ConfirmDialog>
      )}
    </Card>
  );
}
