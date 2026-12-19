"use client";

import { useEffect, useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelNoticeAction,
  countNoticeAudienceAction,
  draftNoticeAction,
  requestNoticeSendAction,
} from "../../actions";

const field = "flex flex-col gap-1";
const select = "border-input bg-field h-11 sm:h-9 rounded-sm border px-2 text-sm";

/** Writes a notice (it can't be edited afterwards: cancel and rewrite). */
export function DraftNoticeForm({ plans }: { plans: { id: string; name: string }[] }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState("service");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");
  // Ticked plans; sent as the list the action reads ("pro, business").
  const [picked, setPicked] = useState<string[]>([]);
  const planList = picked.join(", ");
  const [workspaceIds, setWorkspaceIds] = useState("");
  // Said beside the field, not in the browser's own bubble (QA AD24-04).
  const [errors, setErrors] = useState<{ subject?: string; body?: string }>({});
  // How many owners it would reach, before saving (QA AR1-24).
  const [reach, setReach] = useState<{ key: string; text: string } | null>(null);
  const reachKey = `${audience}|${planList}|${workspaceIds}`;
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const result = await countNoticeAudienceAction({
        audience,
        plans: planList,
        workspaceIds,
      });
      if (!live) return;
      setReach({
        key: reachKey,
        text: result.ok
          ? `It would reach ${result.recipients} owner${result.recipients === 1 ? "" : "s"} now.`
          : result.error,
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [audience, planList, workspaceIds, reachKey]);
  const reachText = reach?.key === reachKey ? reach.text : "Counting…";
  return (
    <form
      className="grid gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)] sm:grid-cols-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const found = {
          subject:
            subject.trim().length < 3
              ? subject.trim()
                ? "The subject needs at least 3 characters."
                : "Add a subject."
              : undefined,
          body:
            body.trim().length < 10
              ? body.trim()
                ? "The message needs at least 10 characters."
                : "Add a message."
              : undefined,
        };
        setErrors(found);
        if (found.subject || found.body) {
          document.getElementById(found.subject ? "nt-subject" : "nt-body")?.focus();
          return;
        }
        start(async () => {
          const result = await draftNoticeAction({
            kind,
            subject,
            body,
            audience,
            plans: planList,
            workspaceIds,
          });
          if (result.ok) {
            setSubject("");
            setBody("");
            refreshThen(
              `Saved. It would reach ${result.recipients ?? 0} owner${result.recipients === 1 ? "" : "s"}.`,
            );
          } else showStaffError(result);
        });
      }}
    >
      <h2 className="font-semibold sm:col-span-2">Write a notice</h2>
      <p className="text-muted-foreground text-sm sm:col-span-2">
        Service notices only: incidents, billing, policy changes. Goes to workspace
        owners. No marketing.
      </p>
      <div className={field}>
        <label htmlFor="nt-kind" className="text-sm font-semibold">
          Kind
        </label>
        <select
          id="nt-kind"
          className={select}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="service">Service notice</option>
          <option value="incident">Incident</option>
          <option value="billing">Billing</option>
          <option value="policy">Policy update</option>
        </select>
      </div>
      <div className={field}>
        <label htmlFor="nt-audience" className="text-sm font-semibold">
          Who gets it
        </label>
        <select
          id="nt-audience"
          className={select}
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
        >
          <option value="all">Owners of every workspace</option>
          <option value="plans">Owners of workspaces on some plans</option>
          <option value="workspaces">Owners of chosen workspaces</option>
        </select>
      </div>
      <p
        role="status"
        className={`text-sm sm:col-span-2 ${audience === "all" ? "rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2 font-semibold" : "text-muted-foreground"}`}
      >
        {audience === "all" ? `Every workspace owner. ${reachText}` : reachText}
      </p>
      {audience === "plans" && (
        // A picker, not typed plan ids (NT-2).
        <fieldset className={`${field} sm:col-span-2`}>
          <legend className="mb-1 text-sm font-semibold">Plans</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {plans.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={picked.includes(p.id)}
                  onChange={(e) =>
                    setPicked((now) =>
                      e.target.checked ? [...now, p.id] : now.filter((id) => id !== p.id),
                    )
                  }
                />
                {p.name}
              </label>
            ))}
          </div>
          {picked.length === 0 && (
            <p className="text-muted-foreground text-sm">Tick at least one plan.</p>
          )}
        </fieldset>
      )}
      {audience === "workspaces" && (
        <div className={`${field} sm:col-span-2`}>
          <label htmlFor="nt-workspaces" className="text-sm font-semibold">
            Workspace IDs (from Customers, one per line)
          </label>
          <Textarea
            id="nt-workspaces"
            rows={3}
            value={workspaceIds}
            onChange={(e) => setWorkspaceIds(e.target.value)}
          />
        </div>
      )}
      <div className={`${field} sm:col-span-2`}>
        <label htmlFor="nt-subject" className="text-sm font-semibold">
          Subject
        </label>
        <Input
          id="nt-subject"
          required
          minLength={3}
          maxLength={150}
          value={subject}
          aria-invalid={errors.subject ? true : undefined}
          aria-describedby={errors.subject ? "nt-subject-error" : undefined}
          onChange={(e) => {
            setSubject(e.target.value);
            setErrors((x) => ({ ...x, subject: undefined }));
          }}
        />
        {errors.subject && (
          <p id="nt-subject-error" role="alert" className="text-destructive text-sm">
            {errors.subject}
          </p>
        )}
      </div>
      <div className={`${field} sm:col-span-2`}>
        <label htmlFor="nt-body" className="text-sm font-semibold">
          Message (plain text)
        </label>
        <Textarea
          id="nt-body"
          rows={6}
          required
          minLength={10}
          maxLength={5000}
          value={body}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? "nt-body-error" : undefined}
          onChange={(e) => {
            setBody(e.target.value);
            setErrors((x) => ({ ...x, body: undefined }));
          }}
        />
        {errors.body && (
          <p id="nt-body-error" role="alert" className="text-destructive text-sm">
            {errors.body}
          </p>
        )}
      </div>
      <Button
        type="submit"
        disabled={pending}
        className="sm:col-span-2 sm:justify-self-start"
      >
        Save draft
      </Button>
    </form>
  );
}

/** Ask to send (approved by someone else), or cancel. */
export function NoticeActions({
  id,
  canSend,
  canCancel,
}: {
  id: string;
  canSend: boolean;
  canCancel: boolean;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2">
      {canSend && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await requestNoticeSendAction({ id, reason });
              if (result.ok) {
                refreshThen("Requested. Someone else approves it on Approvals.");
              } else showStaffError(result);
            });
          }}
        >
          <div className={field}>
            <label htmlFor={`nt-reason-${id}`} className="text-xs font-semibold">
              Why it needs sending
            </label>
            <Input
              id={`nt-reason-${id}`}
              required
              minLength={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" disabled={pending}>
            Ask to send
          </Button>
        </form>
      )}
      {canCancel && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={async () => {
            // Cancelling can't be undone, like the other risky actions
            // here it asks first (QA AD24-05).
            if (
              !(await confirmDialog({
                title: "Cancel this notice?",
                description:
                  "It won't be sent. You can't undo this; write a new one instead.",
                confirmLabel: "Cancel notice",
                cancelLabel: "Keep it",
                destructive: true,
              }))
            )
              return;
            start(async () => {
              const result = await cancelNoticeAction({ id });
              if (result.ok) {
                refreshThen("Cancelled.");
              } else showStaffError(result);
            });
          }}
        >
          Cancel
        </Button>
      )}
    </div>
  );
}
