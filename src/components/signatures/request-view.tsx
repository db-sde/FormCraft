"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RequestPageData } from "@/domains/signatures/manage";
import { SignatureChip } from "./signature-chip";
import { LocalTime } from "@/components/local-time";

// As the sealed PDF's audit trail writes it.
const long = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

const MADE_BY: Record<string, string> = {
  trigger: "started by a new response",
  automation: "started by an automation",
  manual: "sent by hand",
  edit: "started again after an edit",
};

const SIGNER_STATUS: Record<string, string> = {
  waiting: "Waiting",
  sent: "Sent",
  opened: "Opened",
  signed: "Signed",
  declined: "Declined",
};

/**
 * A signing request (P3 spec 28, screen sign-02): signers in order, the
 * sealed PDF's hashes, whether the audit trail is intact, the trail with
 * IP and device, and the owner's actions.
 */
export function RequestView({
  formId,
  page,
  canAct,
}: {
  formId: string;
  page: RequestPageData;
  canAct: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState<string | null>(null);
  const live = ["sent", "in_progress", "paused"].includes(page.status);

  async function act(body: object) {
    setBusy(true);
    setProblem(null);
    const response = await fetch(`/api/forms/${formId}/signatures/${page.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
    };
    setBusy(false);
    if (!data.ok) {
      setProblem(data.message ?? "That didn't work.");
      return false;
    }
    router.refresh();
    return true;
  }

  const sha = page.sealedSha256;
  return (
    <div className="flex flex-col gap-4" data-testid="signing-request">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold">{page.title}</h1>
          <p className="text-muted-foreground text-sm">
            {page.responseNumber ? `Response #${page.responseNumber} · ` : ""}
            {MADE_BY[page.madeBy] ?? ""}
          </p>
        </div>
        <SignatureChip status={page.status} label={page.statusLabel} />
      </div>
      {page.status === "voided" && page.voidReason && (
        <p className="rounded-lg bg-[#ecebe8] px-3 py-2 text-sm text-[#3d3c39]">
          Cancelled: {page.voidReason}
        </p>
      )}
      {page.status === "paused" && page.pauseReason && (
        <p className="rounded-lg bg-[#fdecc8] px-3 py-2 text-sm text-[#6b3d00]">
          Paused: {page.pauseReason}. Change the signer&apos;s email to carry on.
        </p>
      )}
      {page.status === "failed" && page.error && (
        <p className="rounded-lg bg-[#fbe0dc] px-3 py-2 text-sm text-[#7a1f16]">
          {page.error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="bg-card flex flex-col gap-3 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">
            Signers · {page.signedCount} of {page.signers.length} signed
          </h2>
          <ol className="flex flex-col divide-y">
            {page.signers.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-2 py-3"
                data-testid="request-signer"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white"
                    style={{ background: s.color }}
                  >
                    {s.position}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      {[s.label, s.email].filter(Boolean).join(" · ")}
                      {s.signedAt && (
                        <>
                          {" · "}
                          <LocalTime iso={s.signedAt} />
                          {` · ${s.kind ?? ""}`}
                        </>
                      )}
                    </p>
                    {s.declineReason && (
                      <p className="mt-1 text-xs text-[#7a1f16]">
                        Declined: “{s.declineReason}”
                      </p>
                    )}
                  </div>
                  {s.signature ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.signature}
                      alt={`${s.name}'s signature`}
                      className="h-9 w-28 object-contain"
                    />
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      {/* A cancelled request's unsigned signers aren't
                          "Sent" any more (round-two retest). */}
                      {page.status === "voided" &&
                      s.status !== "signed" &&
                      s.status !== "declined"
                        ? "Cancelled"
                        : (SIGNER_STATUS[s.status] ?? s.status)}
                    </span>
                  )}
                  {canAct &&
                    ["sent", "in_progress"].includes(page.status) &&
                    (s.status === "sent" || s.status === "opened") &&
                    editing !== s.id && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy || resent === s.id}
                        onClick={async () => {
                          if (await act({ action: "resend_email", signerId: s.id }))
                            setResent(s.id);
                        }}
                      >
                        {resent === s.id ? "Email sent" : "Resend email"}
                      </Button>
                    )}
                  {canAct && live && s.status !== "signed" && editing !== s.id && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(s.id);
                        setEmail(s.email);
                      }}
                    >
                      Change email
                    </Button>
                  )}
                </div>
                {editing === s.id && (
                  <div className="flex gap-2 pl-10">
                    <Input
                      aria-label={`New email for ${s.name}`}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        if (await act({ action: "change_email", signerId: s.id, email }))
                          setEditing(null);
                      }}
                    >
                      Save and resend
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm">
          <h2 className="font-semibold">Sealed PDF</h2>
          {page.sealedAt && sha ? (
            <>
              <p>Sealed {long(page.sealedAt)} IST</p>
              <div>
                <p className="text-muted-foreground text-xs">SHA-256</p>
                <p className="font-mono text-[12px] break-all" data-testid="sealed-sha">
                  {sha.match(/.{1,16}/g)?.join(" ")}
                </p>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">Sealed once everyone has signed.</p>
          )}
          {page.originalSha256 && (
            <p className="text-muted-foreground text-xs">
              Original{" "}
              <span className="font-mono">{page.originalSha256.slice(0, 16)}…</span>
            </p>
          )}
          {page.pages ? (
            <p className="text-muted-foreground text-xs">
              {page.pages} {page.pages === 1 ? "page" : "pages"}
              {page.sealedAt ? " and the audit certificate" : ""}
            </p>
          ) : null}
          <p className="flex items-center gap-1.5" data-testid="audit-intact">
            {page.intact ? (
              <>
                <CircleCheck className="size-4 text-[#2f6b2a]" /> Audit trail intact
              </>
            ) : (
              <>
                <CircleAlert className="size-4 text-[#b3261e]" /> Audit trail damaged
              </>
            )}
          </p>
          {page.copiesSentAt && (
            <p className="text-muted-foreground text-xs">
              Signed copy emailed to all {page.signers.length} signers
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {page.sealedAt && (
              <Button asChild size="sm">
                <a href={`/api/forms/${formId}/signatures/${page.id}/download`}>
                  <Download className="size-4" /> Download signed PDF
                </a>
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <a href="/verify" target="_blank" rel="noreferrer">
                Open verify page
              </a>
            </Button>
          </div>
          {canAct && live && (
            <div className="border-t pt-3">
              {voiding ? (
                <div className="flex flex-col gap-2">
                  <Input
                    aria-label="Why cancel it"
                    placeholder="Why cancel it"
                    value={reason}
                    maxLength={500}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy || reason.trim().length < 5}
                      onClick={async () => {
                        if (await act({ action: "void", reason })) setVoiding(false);
                      }}
                    >
                      Cancel request
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setVoiding(false)}
                    >
                      Keep it
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setVoiding(true)}
                >
                  Cancel this request
                </Button>
              )}
            </div>
          )}
          {canAct && page.status === "expired" && (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => act({ action: "resend", days: 14 })}
            >
              Resend with a new date (14 days)
            </Button>
          )}
          {problem && <p className="text-destructive text-sm">{problem}</p>}
        </section>
      </div>

      <section className="bg-card flex flex-col gap-3 rounded-xl border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Audit trail{" "}
            <span className="text-muted-foreground font-normal">
              {page.events.length} events
            </span>
          </h2>
          <Button asChild size="sm" variant="outline">
            <a href={`/api/forms/${formId}/signatures/${page.id}/audit.csv`}>
              Export CSV
            </a>
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="audit-table">
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="py-2 pr-3 font-medium">Time (IST)</th>
                <th className="py-2 pr-3 font-medium">Who</th>
                <th className="py-2 pr-3 font-medium">Event</th>
                <th className="py-2 pr-3 font-medium">IP address</th>
                <th className="py-2 font-medium">Device</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {page.events.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <LocalTime iso={e.at} />
                  </td>
                  <td className="py-2 pr-3">{e.who}</td>
                  <td className="py-2 pr-3">{e.detail}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{e.ip ?? ""}</td>
                  <td className="py-2 text-xs">{e.ip ? e.device : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground text-xs">
          Each event stores the hash of the one before it. The audit certificate page in
          the PDF also shows times in UTC.
        </p>
      </section>
    </div>
  );
}
