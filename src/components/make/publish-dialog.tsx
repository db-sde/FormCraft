"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoMark } from "@/components/app-shell/brand";
import { GoogleSignIn } from "@/components/auth/auth-providers";
import { sendMakeCodeAction, verifyMakeCodeAction } from "@/app/make/actions";
import { HeardFromField } from "@/components/auth/heard-from-field";
import { claimDraft } from "./claim-draft";
import { DRAFT_DAYS, readDraft } from "./make-draft";

/**
 * "Save and publish your form" (growth flywheel v1, screen 06b): sign-up
 * happens here, at Publish, in one step: Google, or a code by
 * email typed on this page (so the draft in this browser is still here).
 * Then the draft is saved to the new account and published.
 */
export function PublishDialog({
  open,
  onOpenChange,
  title,
  questionCount,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  questionCount: number;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [heardFrom, setHeardFrom] = useState("");

  const askForCode = async () => {
    setBusy(true);
    setError(null);
    const result = await sendMakeCodeAction(email);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setStep("code");
    return true;
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    const result = await verifyMakeCodeAction(email, code, heardFrom || null);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    if (result.next) {
      // A second factor first; /make/finish publishes after it.
      window.location.assign(result.next);
      return;
    }
    const draft = readDraft();
    if (!draft) {
      router.push("/dashboard");
      return;
    }
    const claimed = await claimDraft(draft);
    if ("error" in claimed) {
      setBusy(false);
      setError(claimed.error);
      return;
    }
    router.push(claimed.href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-w-[460px] flex-col gap-5 p-8 max-sm:p-6">
        <p className="flex items-center gap-2 text-[14px] font-semibold">
          <LogoMark size={20} /> Haikuform
        </p>
        <div className="flex flex-col gap-2">
          <DialogTitle className="text-[24px] leading-tight font-bold tracking-tight">
            Save and publish your form
          </DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed">
            {step === "email"
              ? `Create a free account to put “${title}” live. Your ${questionCount} ${
                  questionCount === 1 ? "question stays" : "questions stay"
                } exactly as you wrote them.`
              : `We sent a code to ${email}. Enter it to create your account and publish. It works for 10 minutes.`}
          </DialogDescription>
        </div>

        {step === "email" ? (
          <>
            <GoogleSignIn next="/make/finish" />
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void askForCode();
              }}
            >
              <Label htmlFor="make-email" className="text-[13.5px] font-bold">
                Work or personal email
              </Label>
              <Input
                id="make-email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "make-error" : undefined}
                className="h-12 text-base"
              />
              <HeardFromField
                id="make-heard-from"
                value={heardFrom}
                onChange={setHeardFrom}
              />
              {error && (
                <p id="make-error" role="alert" className="text-destructive text-[13px]">
                  {error}
                </p>
              )}
              <Button type="submit" className="h-12 text-[15px]" disabled={busy}>
                {busy && <ButtonSpinner />}
                Email me a code
              </Button>
            </form>
          </>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void verify();
            }}
          >
            <Label htmlFor="make-code" className="text-[13.5px] font-bold">
              Code from the email
            </Label>
            <Input
              id="make-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={12}
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "make-error" : undefined}
              className="h-12 text-center text-[20px] tracking-[0.3em] tabular-nums"
            />
            {error && (
              <p id="make-error" role="alert" className="text-destructive text-[13px]">
                {error}
              </p>
            )}
            <Button type="submit" className="h-12 text-[15px]" disabled={busy}>
              {busy && <ButtonSpinner />}
              Publish my form
            </Button>
            <div className="text-muted-foreground flex flex-wrap justify-between gap-2 text-[13px]">
              <button
                type="button"
                className="fc-focus underline underline-offset-2"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                  setResent(false);
                }}
              >
                Use a different email
              </button>
              <button
                type="button"
                className="fc-focus underline underline-offset-2"
                disabled={busy}
                onClick={() => void askForCode().then((ok) => setResent(ok))}
              >
                {resent ? "New code sent" : "Send a new code"}
              </button>
            </div>
          </form>
        )}

        <p className="text-muted-foreground text-[13px] leading-relaxed">
          Free plan, no card needed. Not ready? Close this and your draft stays in this
          browser for {DRAFT_DAYS} days.
        </p>
      </DialogContent>
    </Dialog>
  );
}
