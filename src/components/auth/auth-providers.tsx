"use client";

import { createContext, useContext } from "react";
import { googleSignInAction } from "@/app/(auth)/actions";

const GoogleEnabled = createContext(false);

/** Which sign-in providers are switched on, from the auth layout. */
export function AuthProviders({
  google,
  children,
}: {
  google: boolean;
  children: React.ReactNode;
}) {
  return <GoogleEnabled.Provider value={google}>{children}</GoogleEnabled.Provider>;
}

/**
 * "Continue with Google", first, then "or" before the email form (phone
 * fixes P2-13). Nothing at all where Google isn't set up.
 */
export function GoogleSignIn({ next }: { next?: string | null }) {
  const enabled = useContext(GoogleEnabled);
  if (!enabled) return null;
  return (
    <>
      <form action={googleSignInAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <button
          type="submit"
          className="fc-focus border-input bg-card hover:bg-hover-wash flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[12px] border text-base font-bold sm:h-[46px] sm:text-[15px]"
        >
          <GoogleMark />
          Continue with Google
        </button>
      </form>
      <div
        aria-hidden
        className="text-muted-foreground flex items-center gap-3 text-[13px] before:h-px before:flex-1 before:bg-[var(--border)] after:h-px after:flex-1 after:bg-[var(--border)]"
      >
        or
      </div>
    </>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
      />
    </svg>
  );
}
