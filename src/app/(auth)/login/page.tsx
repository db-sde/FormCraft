"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { logInAction, type ActionResult } from "../actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import Link from "next/link";
import {
  AuthActions,
  AuthCard,
  AuthField,
  AuthFooter,
  AuthNotice,
} from "@/components/auth/auth-ui";
import { GoogleSignIn } from "@/components/auth/auth-providers";
import { useProductBrand } from "@/components/app-shell/product-brand";
import { PasswordField } from "@/components/auth/password-field";

const initialState: ActionResult = {};

/** ?next= comes from the middleware when it bounced an unauthenticated
 * visitor off a protected page; it's validated server-side. */
function NextField() {
  const next = useSearchParams().get("next");
  return next ? <input type="hidden" name="next" value={next} /> : null;
}

function Google() {
  return <GoogleSignIn next={useSearchParams().get("next")} />;
}

/** Signing in without the password (phone fixes P2-13). */
function MagicLink() {
  const next = useSearchParams().get("next");
  return (
    <Link
      href={next ? `/login/link?next=${encodeURIComponent(next)}` : "/login/link"}
      className="fc-focus decoration-primary -mt-2 flex min-h-11 w-fit items-center rounded-xs text-[14px] font-semibold underline decoration-2 underline-offset-[3px]"
    >
      Email me a sign-in link instead
    </Link>
  );
}

const NOTICES: Record<string, { tone: "info" | "warn"; text: string }> = {
  confirm_failed: {
    tone: "info",
    text: "We couldn't sign you in from that link. If you just confirmed your email, log in below.",
  },
  google_failed: {
    tone: "warn",
    text: "We couldn't start signing in with Google. Try again, or log in with your email.",
  },
  session_ended: {
    tone: "info",
    text: "Your workspace signs people out after a set time, or an admin signed everyone out. Log in again to continue.",
  },
  link_invalid: {
    tone: "warn",
    text: "That password reset link has expired or was already used. Use “Forgot password?” to get a new one.",
  },
};

/** Explains where an emailed auth link left the user (see /auth/confirm). */
function LinkNotice() {
  const notice = NOTICES[useSearchParams().get("notice") ?? ""];
  return notice ? <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice> : null;
}

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(logInAction, initialState);
  // An agency's own sign-in address (white-label phase C): its words, no
  // sign-up or SSO (client users are invited).
  const brand = useProductBrand();

  return (
    <AuthCard
      title={brand.whiteLabel ? "Sign in" : "Log in"}
      subtitle={
        brand.whiteLabel
          ? `Your forms and responses${brand.agencyName ? `, managed by ${brand.agencyName}` : ""}.`
          : "Welcome back."
      }
    >
      <Suspense>
        <Google />
      </Suspense>
      <form action={formAction} className="flex flex-1 flex-col gap-[22px] sm:gap-[18px]">
        {state.error ? (
          <AuthNotice tone={state.errorTone ?? "error"}>{state.error}</AuthNotice>
        ) : (
          <Suspense>
            <LinkNotice />
          </Suspense>
        )}
        <Suspense>
          <NextField />
        </Suspense>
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
        <PasswordField
          id="password"
          name="password"
          label="Password"
          autoComplete="current-password"
          error={state.fieldErrors?.password}
          link={{ href: "/forgot-password", label: "Forgot password?" }}
          required
        />
        <Suspense>
          <MagicLink />
        </Suspense>
        <AuthActions>
          <Button
            type="submit"
            size="auth"
            className="shadow-card h-[52px] w-full text-base sm:h-[46px] sm:text-[15px]"
            disabled={pending}
            data-loading={pending || undefined}
          >
            {pending && <ButtonSpinner />}
            {brand.whiteLabel
              ? pending
                ? "Signing in…"
                : "Sign in"
              : pending
                ? "Logging in…"
                : "Log in"}
          </Button>
          {!brand.whiteLabel && (
            <>
              <AuthFooter
                text="Don't have an account?"
                link={{ href: "/signup", label: "Sign up" }}
              />
              <AuthFooter
                text="Company account?"
                link={{ href: "/login/sso", label: "Log in with SSO" }}
              />
            </>
          )}
        </AuthActions>
      </form>
    </AuthCard>
  );
}
