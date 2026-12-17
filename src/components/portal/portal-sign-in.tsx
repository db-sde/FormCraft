"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * The portal's sign-in (P3 spec 31): email, then the 6-digit code. The
 * first step always says the same thing, so the page never tells who
 * has sent forms.
 */
export function PortalSignIn({
  basePath,
  sharedComputers,
}: {
  basePath: string;
  sharedComputers: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function post(path: string, body: object) {
    const res = await fetch(`${basePath}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
    };
    return { ok: res.ok && data.ok === true, message: data.message ?? null };
  }

  async function askForCode(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    const result = await post("code", { email });
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? "That didn't work. Try again.");
      return;
    }
    setSent(result.message);
    setStep("code");
    setCode("");
    setWait(60);
  }

  async function checkCode(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await post("verify", {
      email,
      code,
      keep: sharedComputers ? false : keep,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? "That code isn't right.");
      return;
    }
    router.refresh();
  }

  const clock = `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`;

  return (
    <div className="flex flex-col gap-4" data-testid="portal-sign-in">
      <h2 className="text-[18px] font-bold">Sign in to see your forms</h2>
      {step === "email" ? (
        <form onSubmit={askForCode} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="portal-email">Your email</Label>
            <Input
              id="portal-email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !email}>
            {busy ? "Sending…" : "Email me a code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={checkCode} className="flex flex-col gap-3">
          <p className="text-muted-foreground text-[14px]" role="status">
            {sent}
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="portal-code">6-digit code</Label>
            <Input
              id="portal-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="text-center text-[20px] tracking-[0.3em]"
            />
          </div>
          {!sharedComputers && (
            <label className="flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => setKeep(e.target.checked)}
              />
              Keep me signed in
            </label>
          )}
          <Button type="submit" disabled={busy || code.replace(/\D/g, "").length !== 6}>
            {busy ? "Checking…" : "Sign in"}
          </Button>
          <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <button
              type="button"
              className="fc-focus underline underline-offset-2"
              onClick={() => {
                setStep("email");
                setError(null);
              }}
            >
              Use another email
            </button>
            {wait > 0 ? (
              <span>Send a new code in {clock}</span>
            ) : (
              <button
                type="button"
                className="fc-focus underline underline-offset-2"
                onClick={() => void askForCode()}
                disabled={busy}
              >
                Send a new code
              </button>
            )}
          </div>
        </form>
      )}
      {error && (
        <p
          className="text-destructive text-[14px]"
          role="status"
          data-testid="portal-error"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/** Sign out, or sign out on all devices. */
export function PortalSignOut({
  basePath,
  everywhere = false,
  children,
  className,
}: {
  basePath: string;
  everywhere?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={className}
      onClick={async () => {
        setBusy(true);
        await fetch(`${basePath}/sign-out`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ everywhere }),
        });
        router.refresh();
      }}
    >
      {children}
    </button>
  );
}
