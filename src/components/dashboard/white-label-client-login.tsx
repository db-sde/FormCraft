"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Info, RotateCw, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveValue } from "@/lib/live-value";
import { savedProductName } from "./white-label-name";
import {
  addAppHostAction,
  checkAppHostAction,
  removeAppHostAction,
} from "@/app/(dashboard)/settings/white-label-actions";

/** The agency's client sign-in address, as the settings page passes it
 * (P1 spec 3, phase C). */
export type ClientLoginView = {
  host: string;
  status: "pending" | "verified" | "error";
  lastError: string | null;
  records: { type: string; name: string; value: string; purpose: string }[];
};

type Result = { ok: true; message?: string } | { ok: false; message: string };
type CheckedHost = {
  host: string;
  status: ClientLoginView["status"];
  lastError: string | null;
};

/**
 * "Client login": clients sign in at the agency's own address, such as
 * forms.acme.agency, and see only the agency's brand. The agency's own
 * workspace sets it up; client workspaces see where their people sign in.
 */
export function WhiteLabelClientLogin({
  login: loaded,
  isHome,
  productName: serverName,
  agencyName,
  enabled,
}: {
  login: ClientLoginView | null;
  isHome: boolean;
  productName: string;
  agencyName: string;
  /** White-label is on for the agency's own workspace. */
  enabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const productName = useLiveValue(savedProductName) || serverName;
  const [host, setHost] = useState("");
  const [error, setError] = useState<string | null>(null);
  // What "Check records" just found, shown at once rather than after the
  // page refreshes (QA BUG-58). Only for the address it was checked for.
  const [checked, setChecked] = useState<CheckedHost | null>(null);
  const login =
    loaded && checked?.host === loaded.host
      ? { ...loaded, status: checked.status, lastError: checked.lastError }
      : loaded;

  function run(action: () => Promise<Result & { host?: CheckedHost }>) {
    setError(null);
    start(async () => {
      const result = await action();
      setChecked(result.host ?? null);
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
      } else if (result.message) toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <section
      className="border-border bg-card flex flex-col gap-4 rounded-lg border p-5"
      aria-labelledby="wl-login"
    >
      <div className="flex flex-col gap-1">
        <h2 id="wl-login" className="text-[17px] font-bold">
          Client login
        </h2>
        <p className="text-muted-foreground text-[14px]">
          {isHome
            ? `Your clients sign in at your own address and see ${productName}, with your logo and colour. They see only their workspaces, and no Haikuform plans or pricing.`
            : login?.status === "verified"
              ? `This client's people sign in at ${login.host}.`
              : `${agencyName} hasn't set up its own sign-in address yet.`}
        </p>
      </div>

      {!isHome ? null : !login ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addAppHostAction({ host }));
          }}
        >
          <div className="flex max-w-[420px] flex-col gap-1.5">
            <Label htmlFor="wl-login-host">Sign-in address</Label>
            <Input
              id="wl-login-host"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="forms.youragency.com"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              required
            />
            <p className="text-muted-foreground text-[12.5px]">
              A subdomain you own, not one your forms already use.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-[13px]">
              {error}
            </p>
          )}
          <div>
            <Button type="submit" disabled={pending || !host.trim()}>
              {pending && <ButtonSpinner />} Add address
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="grid gap-3 text-[14px] md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-muted-foreground text-[13px]">Sign-in address</dt>
              <dd className="truncate font-mono">{login.host}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-muted-foreground text-[13px]">Shows</dt>
              <dd className="truncate">{productName}</dd>
            </div>
          </dl>

          <div className="border-border flex flex-col gap-3 border-t pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="fc-caption text-[11px]">
                Add these records at your DNS provider
              </span>
              <span className="flex-1" />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => run(() => checkAppHostAction())}
                disabled={pending}
                className="min-h-11 md:min-h-8"
              >
                {pending ? <ButtonSpinner /> : <RotateCw className="size-3.5" />} Check
                records
              </Button>
            </div>
            <ul
              className="divide-border flex flex-col divide-y"
              aria-label="Sign-in DNS records"
            >
              {login.records.map((r) => (
                <li
                  key={r.type}
                  className="grid grid-cols-[minmax(0,1fr)_44px] items-start gap-x-3 gap-y-1 py-3 md:grid-cols-[64px_minmax(0,1fr)_minmax(0,1.4fr)_44px]"
                >
                  <span className="font-mono text-[13px] font-bold">
                    {r.type}
                    <span className="text-muted-foreground font-sans font-normal md:hidden">
                      {" "}
                      · {r.purpose}
                    </span>
                  </span>
                  <span className="col-start-1 font-mono text-[13px] break-all md:col-start-auto">
                    {r.name}
                  </span>
                  <span className="text-muted-foreground col-start-1 font-mono text-[13px] break-all md:col-start-auto">
                    {r.value}
                  </span>
                  <span className="col-start-2 row-span-3 row-start-1 flex justify-end md:col-start-auto md:row-span-1 md:row-start-auto">
                    <button
                      type="button"
                      aria-label={`Copy the ${r.type} value`}
                      className="border-border hover:bg-muted inline-flex size-11 items-center justify-center rounded-full border md:size-9"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(r.value)
                          .then(() => toast.success("Copied."));
                      }}
                    >
                      <Copy className="size-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {login.status === "verified" ? (
              <p className="flex gap-2 rounded-sm bg-[var(--alert-success-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-success-fg)]">
                <Info className="mt-0.5 size-4 shrink-0" />
                {enabled
                  ? `Verified. Clients sign in at ${login.host}, and invitations link there.`
                  : `Verified. Turn white-label on above: until then ${login.host} shows "This address is not in use".`}
              </p>
            ) : (
              <p
                className={
                  login.status === "error"
                    ? "flex gap-2 rounded-sm bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-error-fg)]"
                    : "flex gap-2 rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-warning-fg)]"
                }
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {login.lastError ? `${login.lastError} ` : ""}
                  Until it&apos;s verified, clients sign in on our address. We check every
                  hour.
                </span>
              </p>
            )}
            {error && (
              <p role="alert" className="text-destructive text-[13px]">
                {error}
              </p>
            )}
          </div>
          <div className="flex">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              className="text-destructive min-h-11 md:min-h-8"
              onClick={() => {
                if (
                  window.confirm(
                    `Remove ${login.host}? Clients sign in on our address again, and anyone signed in there is signed out.`,
                  )
                ) {
                  run(() => removeAppHostAction());
                }
              }}
            >
              Remove address
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
