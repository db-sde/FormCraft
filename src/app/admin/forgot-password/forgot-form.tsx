"use client";

import { useActionState } from "react";
import { AuthActions, AuthField, AuthNotice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { requestStaffResetAction, type PasswordState } from "../password-actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(
    requestStaffResetAction,
    {},
  );
  if (state.ok) return <AuthNotice tone="info">{state.ok}</AuthNotice>;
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
      <AuthActions>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sending…" : "Email me a reset link"}
        </Button>
      </AuthActions>
    </form>
  );
}
