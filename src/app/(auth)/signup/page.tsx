"use client";

import { HeardFromField } from "@/components/auth/heard-from-field";
import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { signUpAction, type ActionResult } from "../actions";
import { checkoutPathFor, parseBilling } from "@/domains/billing/currency";
import { Button, ButtonSpinner } from "@/components/ui/button";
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

/** Where to land after confirming the email: back to an invitation, or
 * to checkout for the plan picked on Pricing (phone fixes P0-3). */
function useNext(): string | null {
  const params = useSearchParams();
  return (
    params.get("next") ??
    checkoutPathFor({
      plan: params.get("plan"),
      billing: params.get("billing"),
      currency: params.get("currency"),
    })
  );
}

function NextField() {
  const next = useNext();
  return next ? <input type="hidden" name="next" value={next} /> : null;
}

function Google() {
  return <GoogleSignIn next={useNext()} />;
}

const PAID_PLANS: Record<string, string> = {
  starter: "Starter",
  pro: "Pro",
  business: "Business",
};

/** "You picked Pro": the plan from Pricing, kept through signup. */
function PickedPlan() {
  const params = useSearchParams();
  const name = PAID_PLANS[params.get("plan") ?? ""];
  if (!name) return null;
  const yearly = parseBilling(params.get("billing")) === "yearly";
  return (
    <AuthNotice tone="info">
      You picked {name}, billed {yearly ? "yearly" : "monthly"}. Create your account and
      you&apos;ll go straight to paying for it.
    </AuthNotice>
  );
}

/** "Log in" keeps where the visitor was going. */
function LoginLink() {
  const next = useNext();
  return (
    <AuthFooter
      text="Already have an account?"
      link={{
        href: next ? `/login?next=${encodeURIComponent(next)}` : "/login",
        label: "Log in",
      }}
    />
  );
}

export default function SignupPage() {
  const [state, formAction, pending] = useActionState(signUpAction, initialState);
  const brand = useProductBrand();

  return (
    <AuthCard title="Create your account" subtitle="Start building forms in minutes.">
      <Suspense>
        <Google />
      </Suspense>
      <form action={formAction} className="flex flex-1 flex-col gap-[22px] sm:gap-[18px]">
        <Suspense>
          <NextField />
          <PickedPlan />
        </Suspense>
        {state.error && (
          <AuthNotice tone={state.errorTone ?? "error"}>{state.error}</AuthNotice>
        )}
        <AuthField
          id="fullName"
          name="fullName"
          label="Full name"
          autoComplete="name"
          placeholder="Maya Rao"
          defaultValue={state.values?.fullName}
          error={state.fieldErrors?.fullName}
          required
        />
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
          autoComplete="new-password"
          minLength={8}
          helper="At least 8 characters."
          error={state.fieldErrors?.password}
          required
        />
        {/* Where they heard of it (growth flywheel v1), catching people who
            come back later by typing the name. Optional. */}
        {!brand.whiteLabel && <HeardFromField defaultValue={state.values?.heardFrom} />}
        <AuthActions>
          <Button
            type="submit"
            size="auth"
            className="shadow-card h-[52px] w-full text-base sm:h-[46px] sm:text-[15px]"
            disabled={pending}
            data-loading={pending || undefined}
          >
            {pending && <ButtonSpinner />}
            {pending ? "Creating account…" : "Create account"}
          </Button>
          {brand.whiteLabel ? (
            (brand.termsUrl || brand.privacyUrl) && (
              <p className="text-muted-foreground text-center text-[12.5px]">
                By creating an account you agree to {brand.agencyName ?? brand.name}
                &apos;s{" "}
                {[
                  brand.termsUrl && (
                    <a
                      key="t"
                      href={brand.termsUrl}
                      className="underline underline-offset-2"
                    >
                      terms
                    </a>
                  ),
                  brand.privacyUrl && (
                    <a
                      key="p"
                      href={brand.privacyUrl}
                      className="underline underline-offset-2"
                    >
                      privacy policy
                    </a>
                  ),
                ]
                  .filter(Boolean)
                  .flatMap((link, i) => (i ? [" and ", link] : [link]))}
                .
              </p>
            )
          ) : (
            <p className="text-muted-foreground text-center text-[12.5px]">
              By creating an account you agree to the{" "}
              <Link href="/legal/terms" className="underline underline-offset-2">
                terms
              </Link>{" "}
              and{" "}
              <Link href="/legal/privacy" className="underline underline-offset-2">
                privacy policy
              </Link>
              .
            </p>
          )}
          <Suspense
            fallback={
              <AuthFooter
                text="Already have an account?"
                link={{ href: "/login", label: "Log in" }}
              />
            }
          >
            <LoginLink />
          </Suspense>
        </AuthActions>
      </form>
    </AuthCard>
  );
}
