"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { AuthActions, AuthField, AuthNotice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { staffSignInAction, type FormState } from "../actions";

export function StaffSignInForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    staffSignInAction,
    {},
  );
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <AuthNotice tone="error">{state.error}</AuthNotice>}
      <AuthField
        id="email"
        name="email"
        type="email"
        label="Email"
        autoComplete="username"
        required
      />
      <div className="flex flex-col gap-1.5">
        <AuthField
          id="password"
          name="password"
          type={show ? "text" : "password"}
          label="Password"
          link={{ href: "/admin/forgot-password", label: "Forgot password?" }}
          autoComplete="current-password"
          required
        />
        {/* Admin handoff §6 Sign-in: check what was typed before sending. */}
        <button
          type="button"
          aria-pressed={show}
          aria-controls="password"
          onClick={() => setShow((v) => !v)}
          className="fc-focus inline-flex min-h-11 items-center gap-2 self-start rounded-xs text-[13.5px] font-semibold"
        >
          {show ? (
            <EyeOff aria-hidden className="size-4" />
          ) : (
            <Eye aria-hidden className="size-4" />
          )}
          {show ? "Hide password" : "Show password"}
        </button>
      </div>
      <AuthActions>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Signing in…" : "Continue"}
        </Button>
      </AuthActions>
    </form>
  );
}
