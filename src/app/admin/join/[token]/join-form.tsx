"use client";

import { useActionState } from "react";
import { AuthActions, AuthField, AuthNotice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { acceptStaffInviteAction, type JoinState } from "../actions";

export function JoinForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(
    acceptStaffInviteAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <AuthNotice tone="error">{state.error}</AuthNotice>}
      <input type="hidden" name="token" value={token} />
      <AuthField
        id="email"
        label="Email"
        type="email"
        value={email}
        readOnly
        autoComplete="username"
      />
      <AuthField
        id="password"
        name="password"
        type="password"
        label="Password"
        helper="At least 12 characters."
        autoComplete="new-password"
        minLength={12}
        required
      />
      <AuthField
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        label="Confirm password"
        autoComplete="new-password"
        required
      />
      <AuthActions>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Joining…" : "Join"}
        </Button>
      </AuthActions>
    </form>
  );
}
