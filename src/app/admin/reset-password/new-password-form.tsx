"use client";

import { useActionState } from "react";
import { AuthActions, AuthField, AuthNotice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { setStaffPasswordAction, type PasswordState } from "../password-actions";

export function NewPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(
    setStaffPasswordAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <AuthNotice tone="error">{state.error}</AuthNotice>}
      <AuthField
        id="password"
        name="password"
        type="password"
        label="New password"
        helper="At least 12 characters."
        autoComplete="new-password"
        minLength={12}
        required
      />
      <AuthField
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        label="Confirm new password"
        autoComplete="new-password"
        required
      />
      <AuthActions>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Saving…" : "Save new password"}
        </Button>
      </AuthActions>
    </form>
  );
}
