"use client";

import { confirmDialog } from "@/components/ui/confirm";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LocalTime } from "@/components/local-time";
import { createStaffInviteAction, revokeStaffInviteAction } from "../../actions";
import { CodeField, codeReady } from "@/components/admin/confirm-dialog";
import { roleLabel } from "@/lib/admin/requests";

const ROLES = [
  ["admin", "Admin: everything except managing staff"],
  ["support", "Support: look up customers, suspend or restore"],
  ["billing", "Billing: plans and their approvals"],
  ["privacy", "Privacy: privacy requests and their approvals"],
  ["support_responses", "Support, and can read responses with a reason"],
  ["engineer", "Engineer: operations, no customer changes"],
  ["read_only", "Read only: look, change nothing"],
  ["owner", "Owner: full control, including staff"],
] as const;
type Role = (typeof ROLES)[number][0];

/** Roles whose invite waits for a second person's approval. */
// Every invite needs a second person's approval and your code (bug list
// HF-93, decided D-6).

/**
 * Invite someone to the portal (decided 1 Dec 2026): a one-time link for
 * one email and role, shown once to copy and send, valid for 48 hours.
 */
export function InviteStaffForm() {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("support");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [created, setCreated] = useState<{
    link: string;
    needsApproval: boolean;
    expiresAt: string;
    email: string;
  } | null>(null);

  function submit() {
    start(async () => {
      const result = await createStaffInviteAction({
        email,
        displayName: name,
        role,
        reason: reason.trim() || undefined,
        code,
      });
      setCode("");
      if (result.ok) {
        setCreated({ ...result, email: email.trim().toLowerCase() });
        setEmail("");
        setName("");
        setReason("");
        router.refresh();
      } else if (result.why === "step_up_required") {
        router.push(`/admin/two-factor?next=${encodeURIComponent(path)}`);
      } else if (result.why === "session_idle" || result.why === "session_expired") {
        router.push("/admin/login?expired=1");
      } else {
        showStaffError(result);
      }
    });
  }

  if (created) {
    return (
      <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] p-3.5 text-sm text-[var(--alert-success-fg)]">
        <b>Invite link for {created.email}</b>
        <p>
          Copy it now: it isn&apos;t shown again. Send it to them yourself. It works once,
          only for that email, until <LocalTime iso={created.expiresAt} />.
          {created.needsApproval &&
            " It starts working once a second person approves it on Approvals."}
        </p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate font-mono" data-testid="invite-link">
            {created.link}
          </code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard?.writeText(created.link);
              toast.success("Link copied.");
            }}
          >
            Copy link
          </Button>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="self-start"
          onClick={() => setCreated(null)}
        >
          Invite someone else
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex max-w-xl flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Their email
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@degreebaba.com"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Their name
          <Input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Their role
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          className="border-input bg-field h-9 max-w-full min-w-0 rounded-sm border px-2 text-sm font-normal"
        >
          {ROLES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Why (a second person approves it)
        <Textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <CodeField value={code} onChange={setCode} />
      <p className="text-muted-foreground text-xs">
        Every invite needs a second person&apos;s approval before the link works. It lasts
        48 hours and works once. Use an email that isn&apos;t a Haikuform customer
        account.
      </p>
      <Button
        type="submit"
        className="self-start"
        disabled={
          pending ||
          !email.trim() ||
          !name.trim() ||
          reason.trim().length < 5 ||
          !codeReady(code)
        }
      >
        Create invite link
      </Button>
    </form>
  );
}

export type InviteRow = {
  id: string;
  email: string;
  role: string;
  display_name: string;
  status: "ready" | "awaiting_approval" | "used" | "revoked" | "expired" | "rejected";
  created_at: string;
  expires_at: string;
  used_at: string | null;
  created_by_name: string | null;
};

const STATUS: Record<InviteRow["status"], string> = {
  ready: "Waiting for them",
  awaiting_approval: "Waiting for approval",
  used: "Joined",
  revoked: "Revoked",
  expired: "Expired",
  rejected: "Not approved",
};

export function InviteList({ invites }: { invites: InviteRow[] }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  if (invites.length === 0) {
    return <p className="text-muted-foreground text-sm">No invites yet.</p>;
  }
  return (
    <div className="border-border rounded-lg border sm:overflow-x-auto">
      <table className="fc-stack-table w-full text-left text-sm">
        <thead className="bg-background text-muted-foreground text-xs uppercase">
          <tr>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Email</th>
            <th className="px-3 py-2">Role</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">When</th>
            <th className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {invites.map((i) => (
            <tr key={i.id} className="border-border border-t">
              <td data-label="Name" className="px-3 py-2">
                {i.display_name}
              </td>
              <td data-label="Email" className="px-3 py-2 break-all">
                {i.email}
              </td>
              <td data-label="Role" className="px-3 py-2">
                {roleLabel(i.role)}
              </td>
              <td data-label="Status" className="px-3 py-2">
                {STATUS[i.status] ?? i.status}
              </td>
              <td data-label="When" className="px-3 py-2">
                {/* When they joined, not when the link would have run out
                    (QA AR1-23). */}
                {i.status === "used" && i.used_at ? (
                  <>
                    Joined <LocalTime iso={i.used_at} />
                  </>
                ) : i.status === "ready" || i.status === "awaiting_approval" ? (
                  <>
                    Link expires <LocalTime iso={i.expires_at} />
                  </>
                ) : i.status === "expired" ? (
                  <>
                    Expired <LocalTime iso={i.expires_at} />
                  </>
                ) : (
                  <>
                    Created <LocalTime iso={i.created_at} />
                  </>
                )}
              </td>
              <td data-label="" className="px-3 py-2">
                {(i.status === "ready" || i.status === "awaiting_approval") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    aria-label={`Revoke the invite for ${i.email}`}
                    onClick={async () => {
                      if (
                        !(await confirmDialog({
                          title: `Revoke the invite for ${i.email}?`,
                          confirmLabel: "Revoke",
                          destructive: true,
                        }))
                      )
                        return;
                      start(async () => {
                        const result = await revokeStaffInviteAction({ id: i.id });
                        if (result.ok) {
                          refreshThen("Invite revoked.");
                        } else showStaffError(result);
                      });
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
