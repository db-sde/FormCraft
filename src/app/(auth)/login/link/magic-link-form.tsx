"use client";

import { useActionState } from "react";
import { magicLinkAction, type ActionResult } from "../../actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  AuthActions,
  AuthField,
  AuthFooter,
  AuthNotice,
} from "@/components/auth/auth-ui";

const initialState: ActionResult = {};

export function MagicLinkForm({ next, back }: { next: string | null; back: string }) {
  const [state, formAction, pending] = useActionState(magicLinkAction, initialState);
  return (
    <form action={formAction} className="flex flex-1 flex-col gap-[22px] sm:gap-[18px]">
      {state.error && <AuthNotice>{state.error}</AuthNotice>}
      {next && <input type="hidden" name="next" value={next} />}
      <AuthField
        id="email"
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="name@example.com"
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
        required
      />
      <AuthActions>
        <Button
          type="submit"
          size="auth"
          className="shadow-card h-[52px] w-full text-base sm:h-[46px] sm:text-[15px]"
          disabled={pending}
          data-loading={pending || undefined}
        >
          {pending && <ButtonSpinner />}
          {pending ? "Sending…" : "Email me a link"}
        </Button>
        <AuthFooter
          text="Rather use your password?"
          link={{ href: back, label: "Log in" }}
        />
      </AuthActions>
    </form>
  );
}
