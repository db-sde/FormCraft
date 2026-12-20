"use client";

import { useMemo, useRef, useState } from "react";
import { Check, PenLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { FIELD_LABEL, MIN_DECLINE, type FieldKind } from "@/domains/signatures/setup";
import { PdfPages, type Rect } from "./pdf-pages";
import { SignaturePad, type Made } from "./signature-pad";

type Field = {
  id: string;
  slot: number;
  kind: FieldKind;
  page: number;
  rect: Rect;
  required: boolean;
  label?: string;
  mine: boolean;
  color: string;
};

const today = () =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

/**
 * The signing page's client side (P3 spec 28, screen sign-m1): the
 * document with this signer's boxes, "Next field", the Draw/Type sheet,
 * an emailed code when the sender asks for one, consent, Finish signing
 * and Decline.
 */
export function SigningRoom({
  token,
  title,
  workspaceName,
  signerName,
  requireCode,
  signatureTypes,
  fields,
  consentText,
}: {
  token: string;
  title: string;
  workspaceName: string;
  signerName: string;
  requireCode: boolean;
  signatureTypes: "both" | "typed" | "drawn";
  fields: Field[];
  consentText: string;
}) {
  const mine = useMemo(
    () =>
      fields
        .filter((f) => f.mine)
        .sort(
          (a, b) => a.page - b.page || b.rect[1] - a.rect[1] || a.rect[0] - b.rect[0],
        ),
    [fields],
  );
  const [signature, setSignature] = useState<Made | null>(null);
  const [initials, setInitials] = useState<Made | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [sheet, setSheet] = useState<"signature" | "initials" | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<null | "signed" | "declined">(null);
  const [allSigned, setAllSigned] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [needCode, setNeedCode] = useState(requireCode);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const boxes = useRef(new Map<string, HTMLElement>());

  const filled = (f: Field) => {
    if (f.kind === "signature") return Boolean(signature);
    if (f.kind === "initials") return Boolean(initials);
    if (f.kind === "date_signed" || f.kind === "full_name") return true;
    if (f.kind === "checkbox") return values[f.id] === true || !f.required;
    if (f.kind === "text")
      return !f.required || String(values[f.id] ?? "").trim().length > 0;
    return true;
  };
  const left = mine.filter((f) => !filled(f)).length;
  const missing = stillToDo(left, consent);
  const initialsName = signerName;

  function nextField() {
    const next = mine.find((f) => !filled(f)) ?? mine[0];
    if (!next) return;
    const el = boxes.current.get(next.id);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (next.kind === "signature" || next.kind === "initials") setSheet(next.kind);
    else el?.querySelector<HTMLElement>("input")?.focus();
  }

  async function post(body: object) {
    const response = await fetch(`/api/sign/${token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      sealing?: boolean;
    };
    return { ok: response.ok && data.ok !== false, ...data };
  }

  async function finish() {
    setProblem(null);
    if (left > 0) {
      setProblem(
        left === 1 ? "1 field is still empty." : `${left} fields are still empty.`,
      );
      nextField();
      return;
    }
    if (!consent) {
      setProblem("Tick the box to agree to sign electronically.");
      return;
    }
    setBusy(true);
    const result = await post({
      action: "sign",
      consent,
      kind: signature?.kind ?? initials?.kind ?? "typed",
      signature: signature?.png ?? null,
      svg: signature?.svg,
      initials: initials?.png ?? null,
      values,
    });
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message ?? "That didn't work. Try again.");
      if (result.message === "Enter the code we emailed you first.") setNeedCode(true);
      return;
    }
    setAllSigned(Boolean(result.sealing));
    setDone("signed");
  }

  async function decline() {
    setProblem(null);
    setBusy(true);
    const result = await post({ action: "decline", reason });
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message ?? "That didn't work. Try again.");
      return;
    }
    setDeclining(false);
    setDone("declined");
  }

  async function sendCode() {
    setProblem(null);
    setBusy(true);
    const result = await post({ action: "send_code" });
    setBusy(false);
    if (!result.ok) setProblem(result.message ?? "The code couldn't be sent.");
    else setCodeSent(true);
  }

  async function checkCode() {
    setProblem(null);
    setBusy(true);
    const result = await post({ action: "check_code", code: code.trim() });
    setBusy(false);
    if (!result.ok) setProblem(result.message ?? "That code isn't right.");
    else setNeedCode(false);
  }

  if (done) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6 text-[#17181c]">
        <div className="max-w-md rounded-[18px] border border-[#e6e3dd] bg-white p-7 text-center">
          <span
            className={cn(
              "mx-auto grid size-11 place-items-center rounded-full",
              done === "signed"
                ? "bg-[#e3f1dd] text-[#2f6b2a]"
                : "bg-[#ecebe8] text-[#6b6a66]",
            )}
          >
            {done === "signed" ? <Check className="size-5" /> : <X className="size-5" />}
          </span>
          <h1 className="mt-3 text-[20px] font-bold">
            {done === "signed" ? "You signed it" : "You declined to sign"}
          </h1>
          <p className="mt-2 text-[14px] text-[#6b6a66]">
            {done === "declined"
              ? `${workspaceName} has been told, with your reason.`
              : allSigned
                ? "Everyone has signed. The signed copy is on its way to your email."
                : "We'll email you the signed copy once everyone has signed."}
          </p>
        </div>
      </main>
    );
  }

  const initialsOf = workspaceName
    .split(/\s+/)
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <main className="min-h-dvh bg-[#f1efea] text-[#17181c]">
      <header className="sticky top-0 z-20 border-b border-[#e6e3dd] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[900px] items-center gap-3 px-4 py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#17181c] text-[13px] font-bold text-white">
            {initialsOf || "HF"}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-bold">{title}</h1>
            <p className="truncate text-[13px] text-[#6b6a66]">{workspaceName}</p>
          </div>
        </div>
        <div className="mx-auto flex max-w-[900px] items-center justify-between gap-3 px-4 pb-3">
          <p className="text-[14px] font-semibold">
            Fields for you: {mine.length}
            <span
              className={cn(
                "ml-2 rounded-full px-2 py-0.5 text-[12px]",
                left ? "bg-[#fff6d6]" : "bg-[#e3f1dd] text-[#2f6b2a]",
              )}
              data-testid="fields-left"
            >
              {left ? `${left} left` : "All filled"}
            </span>
          </p>
          {left > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={nextField}>
              Next field
            </Button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-[900px] px-3 py-4">
        <PdfPages
          url={`/api/sign/${token}/document`}
          overlay={(page, tools) =>
            fields
              .filter((f) => f.page === page)
              .map((f) => {
                const box = tools.toBox(f.rect);
                const fontSize = Math.max(
                  9,
                  Math.min(15, box.height * 0.45, box.width / 9),
                );
                const style = {
                  left: box.left,
                  top: box.top,
                  width: box.width,
                  height: box.height,
                  borderColor: f.color,
                  fontSize,
                };
                const register = (el: HTMLElement | null) => {
                  if (el) boxes.current.set(f.id, el);
                  else boxes.current.delete(f.id);
                };
                if (!f.mine) {
                  return (
                    <div
                      key={f.id}
                      aria-hidden
                      className="pointer-events-none absolute rounded-[4px] border border-dashed opacity-50"
                      style={style}
                    />
                  );
                }
                const base =
                  "absolute flex items-center rounded-[4px] border-2 bg-white/70 px-1 text-[#1a1a2e]";
                if (f.kind === "signature" || f.kind === "initials") {
                  const made = f.kind === "signature" ? signature : initials;
                  return (
                    <button
                      key={f.id}
                      ref={register}
                      type="button"
                      data-testid={`field-${f.kind}`}
                      aria-label={
                        made
                          ? `${FIELD_LABEL[f.kind]} added. Change it`
                          : `Tap to ${f.kind === "signature" ? "sign" : "add your initials"}`
                      }
                      onClick={() => setSheet(f.kind as "signature" | "initials")}
                      className={cn(base, "justify-center", !made && "bg-[#fff6d6]/90")}
                      style={style}
                    >
                      {made ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={made.png}
                          alt=""
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="flex items-center gap-1 font-semibold whitespace-nowrap">
                          <PenLine className="size-[1em]" />
                          {f.kind === "signature" ? "Tap to sign" : "Initials"}
                        </span>
                      )}
                    </button>
                  );
                }
                if (f.kind === "date_signed" || f.kind === "full_name") {
                  return (
                    <div key={f.id} ref={register} className={base} style={style}>
                      {f.kind === "date_signed" ? today() : signerName}
                    </div>
                  );
                }
                if (f.kind === "checkbox") {
                  // At least 28px to tap, centred on the box.
                  const size = Math.max(28, box.width, box.height);
                  return (
                    <label
                      key={f.id}
                      ref={register}
                      className={cn(
                        base,
                        "justify-center p-0",
                        values[f.id] !== true && "bg-[#fff6d6]/90",
                      )}
                      style={{
                        ...style,
                        left: box.left + box.width / 2 - size / 2,
                        top: box.top + box.height / 2 - size / 2,
                        width: size,
                        height: size,
                      }}
                    >
                      <input
                        type="checkbox"
                        aria-label={f.label || "Tick to agree"}
                        checked={values[f.id] === true}
                        onChange={(e) =>
                          setValues((v) => ({ ...v, [f.id]: e.target.checked }))
                        }
                        className="size-[18px] accent-[#17181c]"
                      />
                    </label>
                  );
                }
                return (
                  <div
                    key={f.id}
                    ref={register}
                    className={cn(base, "p-0")}
                    style={style}
                  >
                    <input
                      aria-label={f.label || "Text"}
                      value={String(values[f.id] ?? "")}
                      maxLength={200}
                      onChange={(e) =>
                        setValues((v) => ({ ...v, [f.id]: e.target.value }))
                      }
                      className="h-full w-full bg-transparent px-1 outline-none"
                      style={{ fontSize }}
                    />
                  </div>
                );
              })
          }
        />
      </div>

      <footer className="sticky bottom-0 z-20 border-t border-[#e6e3dd] bg-white">
        <div className="mx-auto flex max-w-[900px] flex-col gap-3 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {needCode ? (
            <div className="flex flex-col gap-2" data-testid="code-step">
              <p className="text-[14px]">
                The sender asked us to check it&apos;s you. We&apos;ll email you a 6-digit
                code.
              </p>
              {codeSent ? (
                <div className="flex gap-2">
                  <input
                    aria-label="Code from your email"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    className="w-36 rounded-[10px] border border-[#d8d5cf] px-3 py-2 text-[16px] tracking-[0.2em]"
                  />
                  <Button
                    type="button"
                    onClick={checkCode}
                    disabled={busy || code.length !== 6}
                  >
                    Check code
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={sendCode}
                    disabled={busy}
                  >
                    Send again
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  onClick={sendCode}
                  disabled={busy}
                  className="w-fit"
                >
                  Email me a code
                </Button>
              )}
            </div>
          ) : (
            <>
              <label className="flex items-start gap-2 text-[13px] leading-snug">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{consentText}</span>
              </label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  onClick={finish}
                  disabled={busy || missing !== null}
                  aria-describedby={missing ? "sign-missing" : undefined}
                  className="flex-1"
                >
                  {busy ? "Signing…" : "Finish signing"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDeclining(true)}
                  disabled={busy}
                >
                  Decline
                </Button>
              </div>
              {missing && (
                <p
                  id="sign-missing"
                  className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#5e626b]"
                >
                  {missing}
                  {left > 0 && (
                    <button
                      type="button"
                      onClick={nextField}
                      className="font-medium underline underline-offset-2"
                    >
                      Go to the next field
                    </button>
                  )}
                </p>
              )}
            </>
          )}
          {problem && (
            <p
              className="text-[13px] font-medium text-[#b3261e]"
              data-testid="sign-problem"
            >
              {problem}
            </p>
          )}
        </div>
      </footer>

      {sheet && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
          onClick={() => setSheet(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "signature" ? "Your signature" : "Your initials"}
            className="w-full max-w-[560px] rounded-t-[20px] bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-[20px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[17px] font-bold">
                {sheet === "signature" ? "Your signature" : "Your initials"}
              </h2>
              <button type="button" aria-label="Close" onClick={() => setSheet(null)}>
                <X className="size-5" />
              </button>
            </div>
            <SignaturePad
              name={initialsName}
              types={signatureTypes}
              initials={sheet === "initials"}
              onUse={(made) => {
                if (sheet === "signature") setSignature(made);
                else setInitials(made);
                setSheet(null);
              }}
            />
          </div>
        </div>
      )}

      {declining && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Decline to sign"
            className="flex w-full max-w-[480px] flex-col gap-3 rounded-t-[20px] bg-white p-5 sm:rounded-[20px]"
          >
            <h2 className="text-[17px] font-bold">Decline to sign</h2>
            <p className="text-[14px] text-[#6b6a66]">
              Signing stops for everyone. {workspaceName} sees your reason.
            </p>
            <label className="flex flex-col gap-1 text-[13px] font-medium">
              Reason
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, 500))}
                rows={3}
                className="rounded-[10px] border border-[#d8d5cf] px-3 py-2 text-[15px]"
              />
            </label>
            {problem && (
              <p className="text-[13px] font-medium text-[#b3261e]">{problem}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDeclining(false)}>
                Keep signing
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={decline}
                disabled={busy || reason.trim().length < MIN_DECLINE}
              >
                Decline
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/**
 * What's still to do before "Finish signing" works (bug list HF-102):
 * the button stays off until every required field is filled and the
 * consent box is ticked. The server refuses an incomplete signature too.
 */
export function stillToDo(left: number, consent: boolean): string | null {
  const fields = left === 1 ? "1 more field" : `${left} more fields`;
  if (left > 0 && !consent) return `Fill in ${fields} and tick the box to finish.`;
  if (left > 0) return `Fill in ${fields} to finish.`;
  if (!consent) return "Tick the box to finish.";
  return null;
}
