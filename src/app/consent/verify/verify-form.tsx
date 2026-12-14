"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyCertificateAction, type VerifyState } from "./actions";

const MESSAGES: Record<string, { ok: boolean; text: string }> = {
  match: { ok: true, text: "This certificate matches our records." },
  mismatch: {
    ok: false,
    text: "This file doesn't match our records: it was changed after it was sealed, or it belongs to another certificate.",
  },
  unreadable: {
    ok: false,
    text: "We couldn't read that file. Upload the certificate's JSON file.",
  },
  unknown: { ok: false, text: "There's no certificate with that id." },
  no_file: { ok: false, text: "Choose the certificate's JSON file." },
  rate_limited: { ok: false, text: "Too many checks from here. Try again in an hour." },
};

export function VerifyForm({ initialId }: { initialId: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(
    verifyCertificateAction,
    null,
  );
  const message = state ? MESSAGES[state.outcome] : null;
  return (
    <form
      action={action}
      className="bg-card border-border flex flex-col gap-4 rounded-xl border p-5"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="certificate-id">Certificate id</Label>
        <Input
          id="certificate-id"
          name="id"
          required
          defaultValue={state?.id ?? initialId}
          placeholder="HKC-7Q2M-91XA-4D8E"
          className="font-mono uppercase"
          maxLength={20}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="certificate-file">Certificate file (.json)</Label>
        <Input
          id="certificate-file"
          name="file"
          type="file"
          accept=".json,application/json"
          required
        />
      </div>
      <Button type="submit" disabled={pending} className="self-start">
        {pending && <ButtonSpinner />}
        Check
      </Button>
      <div aria-live="polite">
        {message && (
          <p
            data-testid="verify-result"
            className={
              message.ok
                ? "flex items-start gap-2 rounded-md bg-[#e7f4ec] px-3 py-2.5 text-sm font-semibold text-[#1f5c3d]"
                : "flex items-start gap-2 rounded-md bg-[#fdecea] px-3 py-2.5 text-sm font-semibold text-[#912018]"
            }
          >
            {message.ok ? (
              <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            )}
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
