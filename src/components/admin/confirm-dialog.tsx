"use client";

import { useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "cn";
import { buttonClass, inputClass, labelClass } from "./ui";

/**
 * A real confirm dialog (admin handoff §4): says what happens and who is
 * affected, asks for what the action needs (a reason, the authenticator
 * code), and its final button is worded as the action. Radix traps
 * focus, closes on Esc and returns focus to the button that opened it.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  eyebrow,
  title,
  description,
  children,
  confirmLabel,
  danger = false,
  pending = false,
  disabled = false,
  onConfirm,
  error,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eyebrow?: string;
  title: string;
  description: React.ReactNode;
  children?: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  error?: string | null;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent
        className={cn(
          // Long ones (a plan change lists every limit) scroll inside the
          // screen, so the buttons are always reachable.
          "max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto overscroll-contain rounded-[14px] border-[#E6E3DD] p-6 max-[520px]:top-auto max-[520px]:bottom-0 max-[520px]:max-w-none max-[520px]:translate-y-0 max-[520px]:rounded-b-none sm:max-w-[460px]",
          wide && "sm:max-w-[640px]",
          danger && "border-[#B42318]",
        )}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!disabled && !pending) onConfirm();
          }}
        >
          <div className="flex flex-col gap-2 pr-6">
            {eyebrow && (
              <span className="text-xs font-bold tracking-[0.08em] text-[#B42318] uppercase">
                {eyebrow}
              </span>
            )}
            <DialogTitle className="text-xl font-bold text-[#17181C]">
              {title}
            </DialogTitle>
            <DialogDescription asChild>
              <div className="text-sm leading-relaxed text-[#3D4048]">{description}</div>
            </DialogDescription>
          </div>
          {children}
          {error && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              className={buttonClass()}
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={buttonClass(danger ? "danger-solid" : "primary")}
              disabled={disabled || pending}
            >
              {pending ? "Working…" : confirmLabel}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => React.ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint && (
        <span id={hintId} className="text-[13px] text-[#5E626B]">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="text-[13px] font-bold text-[#B42318]">
          {error}
        </span>
      )}
    </div>
  );
}

export function ReasonField({
  value,
  onChange,
  label = "Reason (required, saved to the audit trail)",
  placeholder,
  min = 5,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  placeholder?: string;
  min?: number;
}) {
  return (
    <Field label={label} hint={`At least ${min} characters.`}>
      {(props) => (
        <textarea
          {...props}
          rows={2}
          maxLength={500}
          required
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputClass, "min-h-[72px] py-2.5")}
        />
      )}
    </Field>
  );
}

/** The 6-digit code from the staff member's authenticator app. */
export function CodeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label="Authenticator code" hint="The 6-digit code in your authenticator app.">
      {(props) => (
        <input
          {...props}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={value}
          placeholder="6 digits"
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className={cn(inputClass, "max-w-[180px] tracking-[0.3em] tabular-nums")}
        />
      )}
    </Field>
  );
}

export const codeReady = (code: string) => /^\d{6}$/.test(code);
