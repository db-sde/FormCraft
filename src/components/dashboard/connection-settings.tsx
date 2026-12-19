"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2 } from "lucide-react";
import {
  connectHubspotAction,
  connectRazorpayAction,
  connectStripeAction,
  disconnectAction,
} from "@/app/(dashboard)/settings/connection-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import type {
  PaymentAccountSummary,
  ProviderUsage,
} from "@/domains/payments/stripe-connect";
import { cn } from "cn";
import { browserZone, formatDateTime } from "@/lib/time/format";

type Status = { label: string | null; status: string } | null;
type PaymentProvider = "stripe" | "razorpay";

const AUTHORIZE_URL = "/api/integrations/stripe/authorize";
const CHANNEL = "fc-stripe-connect";

/** What the callback's `stripe_connect=` result means, in words. */
const CONNECT_RESULTS: Record<string, { ok: boolean; message: string }> = {
  connected: { ok: true, message: "Stripe is connected." },
  declined: { ok: false, message: "Stripe wasn't connected: it was declined in Stripe." },
  expired: {
    ok: false,
    message:
      "That Stripe sign-in expired or was started in another browser. Try again from here.",
  },
  forbidden: { ok: false, message: "Only the owner and admins can connect accounts." },
  not_on_plan: { ok: false, message: notOnPlanMessage("payments") },
  not_configured: {
    ok: false,
    message:
      "Connecting with Stripe isn't set up on this server. Use your own API keys instead.",
  },
  failed_token: {
    ok: false,
    message: "Stripe didn't finish the sign-in, so nothing was saved. Try again.",
  },
  failed_webhook: {
    ok: false,
    message:
      "Stripe signed in, but the webhook couldn't be set up there, so nothing was saved. Try again, or use your own API keys.",
  },
  failed_save: {
    ok: false,
    message: "The connection couldn't be saved. Try again.",
  },
  failed: { ok: false, message: "Something went wrong connecting Stripe. Try again." },
};

function shortDate(iso: string): string {
  return formatDateTime(iso, { ...browserZone(), style: "dayMonth" });
}

/** Settings → Connections: the workspace's Stripe, Razorpay and HubSpot
 * accounts (other screens §6). Stripe connects by signing in to Stripe
 * when the server has Stripe Connect set up; pasted keys stay as the
 * fallback. Secrets go to the server, are checked with the provider and
 * stored encrypted; only labels ever come back. */
export function ConnectionSettings({
  stripe,
  razorpay,
  hubspot,
  payments,
  crm,
  isAdmin,
  stripeWebhookUrl,
  razorpayWebhookUrl,
  stripeAccount,
  usage,
  stripeConnect,
  connectResult,
}: {
  stripe: Status;
  razorpay: Status;
  hubspot: Status;
  payments: boolean;
  crm: boolean;
  isAdmin: boolean;
  stripeWebhookUrl: string;
  razorpayWebhookUrl: string;
  stripeAccount: PaymentAccountSummary | null;
  usage: Record<PaymentProvider, ProviderUsage>;
  /** Stripe Connect is set up on this server. */
  stripeConnect: boolean;
  /** `stripe_connect=` from the callback, in the window it landed in. */
  connectResult: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [token, setToken] = useState("");
  const [rzpKeyId, setRzpKeyId] = useState("");
  const [rzpSecret, setRzpSecret] = useState("");
  const [rzpHook, setRzpHook] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [disconnecting, setDisconnecting] = useState<PaymentProvider | null>(null);
  const handled = useRef(false);

  const run = (
    work: () => Promise<{ ok: boolean; message?: string }>,
    reset?: () => void,
  ) =>
    start(async () => {
      const result = await work();
      // One message slot for every connection: a new attempt replaces the
      // last one's message, so a Stripe error can't outlive a Razorpay try
      // (QA FC17-P09).
      if (result.ok) {
        toast.success(result.message ?? "Done.", { id: "connection-result" });
        reset?.();
      } else
        toast.error(result.message ?? "Something went wrong.", {
          id: "connection-result",
        });
    });

  const showResult = (result: string) => {
    const known = CONNECT_RESULTS[result] ?? CONNECT_RESULTS.failed;
    if (known.ok) toast.success(known.message, { id: "connection-result" });
    else toast.error(known.message, { id: "connection-result" });
  };

  // Stripe's tab and the tab that's waiting talk over one channel. A
  // channel never hears its own messages, so the result is posted on it
  // too; only the tab that posted a result closes when it's acknowledged.
  const channel = useRef<BroadcastChannel | null>(null);
  const sentResult = useRef(false);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CHANNEL);
    channel.current = c;
    c.onmessage = (e: MessageEvent<{ result?: string; ack?: boolean }>) => {
      if (e.data?.ack) {
        // The waiting tab has it: this one (Stripe's) can go.
        if (sentResult.current) window.close();
        return;
      }
      if (typeof e.data?.result !== "string") return;
      setWaiting(false);
      showResult(e.data.result);
      router.refresh();
      c.postMessage({ ack: true });
    };
    return () => {
      c.close();
      channel.current = null;
    };
  }, [router]);

  // The tab Stripe sent back here: show the result, pass it to the tab
  // that's waiting (if any), and drop it from the address.
  useEffect(() => {
    if (!connectResult || handled.current) return;
    handled.current = true;
    showResult(connectResult);
    if (channel.current) {
      sentResult.current = true;
      channel.current.postMessage({ result: connectResult });
    }
    router.replace("/settings?tab=connections", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectResult]);

  const openStripe = () => {
    setWaiting(true);
    const win = window.open(AUTHORIZE_URL, "fc-stripe-connect");
    // Blocked: carry on in this tab instead (a route handler, not a page).
    if (!win) window.location.href = new URL(AUTHORIZE_URL, window.location.origin).href;
  };

  const stripeKeysForm = (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => connectStripeAction(secretKey, webhookSecret),
          () => {
            setSecretKey("");
            setWebhookSecret("");
          },
        );
      }}
    >
      <p className="text-muted-foreground text-[13px] leading-normal">
        In Stripe → Developers → Webhooks, add an endpoint for{" "}
        <code className="font-mono wrap-anywhere">{stripeWebhookUrl}</code> with the
        events <code className="font-mono">checkout.session.*</code> and{" "}
        <code className="font-mono">charge.refunded</code>, then paste its signing secret
        and a secret (or restricted) key below.
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="stripe-key">Secret key</Label>
        <Input
          id="stripe-key"
          type="password"
          autoComplete="off"
          value={secretKey}
          onChange={(e) => setSecretKey(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="stripe-whsec">Webhook signing secret</Label>
        <Input
          id="stripe-whsec"
          type="password"
          autoComplete="off"
          value={webhookSecret}
          onChange={(e) => setWebhookSecret(e.target.value)}
        />
      </div>
      <Button
        type="submit"
        className="self-start"
        disabled={pending || !secretKey || !webhookSecret}
      >
        {pending && <ButtonSpinner />}
        {stripe ? "Replace keys" : "Connect Stripe"}
      </Button>
    </form>
  );

  const razorpayKeysForm = (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => connectRazorpayAction(rzpKeyId, rzpSecret, rzpHook),
          () => {
            setRzpKeyId("");
            setRzpSecret("");
            setRzpHook("");
          },
        );
      }}
    >
      <p className="text-muted-foreground text-[13px] leading-normal">
        In Razorpay → Account &amp; Settings → Webhooks, add{" "}
        <code className="font-mono wrap-anywhere">{razorpayWebhookUrl}</code> with the
        events <code className="font-mono">payment.captured</code>,{" "}
        <code className="font-mono">payment.failed</code>,{" "}
        <code className="font-mono">order.paid</code> and{" "}
        <code className="font-mono">refund.processed</code>, and a secret of your choice.
        Turn on automatic capture. Then paste an API key (Account &amp; Settings → API
        Keys) and that webhook secret below.
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="rzp-key">Key id</Label>
        <Input
          id="rzp-key"
          autoComplete="off"
          placeholder="rzp_live_…"
          value={rzpKeyId}
          onChange={(e) => setRzpKeyId(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="rzp-secret">Key secret</Label>
        <Input
          id="rzp-secret"
          type="password"
          autoComplete="off"
          value={rzpSecret}
          onChange={(e) => setRzpSecret(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="rzp-hook">Webhook secret</Label>
        <Input
          id="rzp-hook"
          type="password"
          autoComplete="off"
          value={rzpHook}
          onChange={(e) => setRzpHook(e.target.value)}
        />
      </div>
      <Button
        type="submit"
        className="self-start"
        disabled={pending || !rzpKeyId || !rzpSecret || !rzpHook}
      >
        {pending && <ButtonSpinner />}
        {razorpay ? "Replace keys" : "Connect Razorpay"}
      </Button>
    </form>
  );

  const stripeTest = stripeAccount ? !stripeAccount.livemode : false;
  const razorpayTest = razorpay?.label?.includes("test mode") ?? false;

  const disconnectForms = disconnecting ? usage[disconnecting].forms : [];
  const disconnectName = disconnecting === "razorpay" ? "Razorpay" : "Stripe";

  return (
    <>
      <SettingsSection
        title="Payments"
        description={
          payments
            ? "Connect once here, then add a payment question to any form. Respondents pay on the provider's page; card details never reach Haikuform."
            : notOnPlanMessage("payments")
        }
      >
        <div className="flex flex-col gap-4">
          <ProviderCard
            letter="S"
            name="Stripe"
            blurb="Cards, Apple Pay, Google Pay and more"
            status={stripe}
          >
            {stripe ? (
              <>
                <ConnectedDetails
                  rows={[
                    [
                      "Account",
                      stripeAccount?.via === "oauth"
                        ? `${stripeAccount.accountName ?? "Stripe account"} (${stripeAccount.accountEnding ?? "…"})`
                        : `Your API key ${(stripe.label ?? "").replace(/ \(test mode\)$/, "")}`,
                    ],
                    ["Mode", stripeTest ? "Test" : "Live"],
                    [
                      "Webhook",
                      webhookText(
                        stripe.status,
                        usage.stripe.lastEventAt,
                        stripeAccount?.via === "oauth",
                      ),
                    ],
                    ["Used by", formsText(usage.stripe.forms.length)],
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href={`https://dashboard.stripe.com/${stripeTest ? "test/" : ""}payments`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Stripe dashboard
                      <ExternalLink aria-hidden />
                    </a>
                  </Button>
                  {isAdmin && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => setDisconnecting("stripe")}
                    >
                      Disconnect…
                    </Button>
                  )}
                </div>
                {payments && isAdmin && (
                  <Folded summary="Replace with your own API keys">
                    {stripeKeysForm}
                  </Folded>
                )}
              </>
            ) : payments && isAdmin ? (
              stripeConnect ? (
                <>
                  <ul className="text-[13.5px] leading-[1.5]">
                    <li>Sign in to Stripe and approve. No keys to copy.</li>
                    <li>Webhooks are set up for you.</li>
                    <li>Payments go straight to your own Stripe account.</li>
                  </ul>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={openStripe}>Connect with Stripe</Button>
                    <span className="text-muted-foreground text-[12.5px]">
                      Opens Stripe in a new window
                    </span>
                  </div>
                  <Folded summary="Use your own API keys instead">
                    <p className="text-muted-foreground mb-2.5 text-[13px] leading-normal">
                      For Stripe accounts you can&apos;t sign in to. You&apos;ll paste a
                      secret key and add a webhook in Stripe.
                    </p>
                    {stripeKeysForm}
                  </Folded>
                </>
              ) : (
                stripeKeysForm
              )
            ) : null}
          </ProviderCard>

          <ProviderCard
            letter="R"
            name="Razorpay"
            blurb="India: cards, UPI, netbanking, wallets (INR)"
            status={razorpay}
          >
            {razorpay ? (
              <>
                <ConnectedDetails
                  rows={[
                    [
                      "Account",
                      `Key ${(razorpay.label ?? "").replace(/ \(test mode\)$/, "")}`,
                    ],
                    ["Mode", razorpayTest ? "Test" : "Live"],
                    [
                      "Webhook",
                      webhookText(razorpay.status, usage.razorpay.lastEventAt, false),
                    ],
                    ["Used by", formsText(usage.razorpay.forms.length)],
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href="https://dashboard.razorpay.com/app/payments"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Razorpay dashboard
                      <ExternalLink aria-hidden />
                    </a>
                  </Button>
                  {isAdmin && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => setDisconnecting("razorpay")}
                    >
                      Disconnect…
                    </Button>
                  )}
                </div>
                {payments && isAdmin && (
                  <Folded summary="Replace keys">{razorpayKeysForm}</Folded>
                )}
              </>
            ) : payments && isAdmin ? (
              razorpayKeysForm
            ) : null}
          </ProviderCard>
        </div>
      </SettingsSection>

      <SettingsSection
        title="HubSpot"
        description={
          crm
            ? "Create or update a HubSpot contact for each response, with the fields you map on each form's Integrations page."
            : notOnPlanMessage("business_apps")
        }
        last
      >
        {hubspot && (
          <div className="bg-background flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm">
            <span className="flex-1">
              Connected: <code className="font-mono text-[12.5px]">{hubspot.label}</code>
              {hubspot.status === "invalid" && (
                <b className="text-destructive ml-2">needs a new token</b>
              )}
            </span>
            {isAdmin && (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => run(() => disconnectAction("hubspot"))}
              >
                Disconnect
              </Button>
            )}
          </div>
        )}
        {crm && isAdmin && (
          <form
            className="flex flex-col gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => connectHubspotAction(token),
                () => setToken(""),
              );
            }}
          >
            <p className="text-muted-foreground text-[13px] leading-normal">
              In HubSpot → Settings → Integrations → Private apps, create an app with the
              contacts read and write scopes, and paste its access token.
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="hubspot-token">Access token</Label>
              <Input
                id="hubspot-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <Button type="submit" className="self-start" disabled={pending || !token}>
              {pending && <ButtonSpinner />}
              {hubspot ? "Replace token" : "Connect HubSpot"}
            </Button>
          </form>
        )}
      </SettingsSection>

      <Dialog open={waiting} onOpenChange={setWaiting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finish connecting in Stripe</DialogTitle>
            <DialogDescription>
              We opened Stripe in a new window. Approve Haikuform there, then come back
              here.
            </DialogDescription>
          </DialogHeader>
          <p className="text-[13.5px]">
            Window didn&apos;t open?{" "}
            <a
              href={AUTHORIZE_URL}
              target="fc-stripe-connect"
              className="font-semibold underline underline-offset-2"
            >
              Open Stripe again
            </a>
          </p>
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 text-[13.5px]"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Waiting for Stripe…
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaiting(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={disconnecting !== null}
        onOpenChange={(open) => !open && setDisconnecting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {disconnectName}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-2">
                {disconnectForms.length > 0 ? (
                  <>
                    <p>
                      {disconnectForms.length === 1
                        ? "This form stops taking payments"
                        : `These ${disconnectForms.length} forms stop taking payments`}{" "}
                      until you connect again:
                    </p>
                    <ul className="text-foreground list-disc pl-5">
                      {disconnectForms.slice(0, 8).map((f) => (
                        <li key={f.id}>{f.title}</li>
                      ))}
                      {disconnectForms.length > 8 && (
                        <li>and {disconnectForms.length - 8} more</li>
                      )}
                    </ul>
                  </>
                ) : (
                  <p>No form takes payments with {disconnectName} right now.</p>
                )}
                {disconnecting === "stripe" && stripeAccount?.via === "oauth" && (
                  <p>
                    Haikuform&apos;s access is removed in Stripe too, with the webhook it
                    set up there.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const provider = disconnecting;
                setDisconnecting(null);
                if (provider) run(() => disconnectAction(provider));
              }}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function webhookText(status: string, lastEventAt: string | null, setUpForYou: boolean) {
  if (status === "invalid") return "Needs attention: the provider refused the key";
  if (lastEventAt) return `Receiving · last event ${shortDate(lastEventAt)}`;
  return setUpForYou ? "Set up · no events yet" : "No events yet";
}

function formsText(count: number) {
  return count === 0 ? "No forms yet" : count === 1 ? "1 form" : `${count} forms`;
}

function ProviderCard({
  letter,
  name,
  blurb,
  status,
  children,
}: {
  letter: string;
  name: string;
  blurb: string;
  status: Status;
  children: React.ReactNode;
}) {
  const badge = !status
    ? { text: "Not connected", cls: "bg-muted text-muted-foreground border-border" }
    : status.status === "invalid"
      ? {
          text: "Needs attention",
          cls: "bg-[var(--alert-error-bg)] text-destructive border-[var(--alert-error-border)]",
        }
      : {
          text: "Connected",
          cls: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)] border-[var(--chip-live-fg)]/30",
        };
  return (
    <section
      aria-label={name}
      className="border-border bg-card flex flex-col gap-3.5 rounded-lg border p-4"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="bg-sumi text-background grid size-9 shrink-0 place-items-center rounded-md text-[15px] font-bold"
        >
          {letter}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold">{name}</h3>
          <p className="text-muted-foreground text-[12.5px]">{blurb}</p>
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap",
            badge.cls,
          )}
        >
          {badge.text}
        </span>
      </div>
      {children}
    </section>
  );
}

function ConnectedDetails({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[13.5px]">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Folded({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="border-border group rounded-md border border-dashed px-3 py-2.5">
      <summary className="fc-focus cursor-pointer rounded-xs text-[13.5px] font-semibold">
        {summary}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}
