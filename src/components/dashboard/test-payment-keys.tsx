"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  connectTestKeysAction,
  disconnectAction,
} from "@/app/(dashboard)/settings/connection-actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/toast";

type Saved = { label: string | null } | null;

/**
 * Payments in test mode (P3 spec 55): test keys for Stripe and Razorpay,
 * used only for test responses. Without them, test payments are
 * simulated.
 */
export function TestPaymentKeys({
  stripe,
  razorpay,
  isAdmin,
}: {
  stripe: Saved;
  razorpay: Saved;
  isAdmin: boolean;
}) {
  return (
    <section
      aria-labelledby="test-keys-title"
      className="border-border flex flex-col gap-3 rounded-lg border p-4"
      data-testid="test-payment-keys"
    >
      <div>
        <h3 id="test-keys-title" className="text-[15px] font-bold">
          Payments in test mode
        </h3>
        <p className="text-muted-foreground text-[13px]">
          Test responses (from a form&apos;s test links) are only ever charged with these
          keys, never your live ones.
        </p>
      </div>
      <KeyRow
        provider="stripe"
        name="Stripe test keys"
        saved={stripe}
        isAdmin={isAdmin}
      />
      <KeyRow
        provider="razorpay"
        name="Razorpay test key"
        saved={razorpay}
        isAdmin={isAdmin}
      />
    </section>
  );
}

function KeyRow({
  provider,
  name,
  saved,
  isAdmin,
}: {
  provider: "stripe" | "razorpay";
  name: string;
  saved: Saved;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [secret, setSecret] = useState("");

  function save() {
    start(async () => {
      const result = await connectTestKeysAction(provider, key, secret);
      if (!result.ok) return void toast.error(result.message);
      toast.success(result.message ?? "Saved.");
      setEditing(false);
      setKey("");
      setSecret("");
      router.refresh();
    });
  }

  function remove() {
    start(async () => {
      const result = await disconnectAction(
        provider === "stripe" ? "stripe_test" : "razorpay_test",
      );
      if (!result.ok) return void toast.error(result.message);
      router.refresh();
    });
  }

  return (
    <div className="border-border flex flex-col gap-2.5 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[14px] font-semibold">{name}</div>
          <div className="text-muted-foreground text-[12.5px]">
            {saved
              ? `${saved.label ?? "Saved"} · Ready`
              : `Not added. ${provider === "stripe" ? "Stripe" : "Razorpay"} payments will be simulated in tests.`}
          </div>
        </div>
        {isAdmin && !editing && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              {saved ? "Replace" : "Add test keys"}
            </Button>
            {saved && (
              <Button size="sm" variant="ghost" onClick={remove} disabled={pending}>
                Remove
              </Button>
            )}
          </div>
        )}
      </div>
      {editing && (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${provider}-test-key`}>
              {provider === "stripe" ? "Test secret key" : "Test key id"}
            </Label>
            <Input
              id={`${provider}-test-key`}
              value={key}
              autoComplete="off"
              placeholder={provider === "stripe" ? "sk_test_…" : "rzp_test_…"}
              onChange={(e) => setKey(e.target.value)}
            />
          </div>
          {provider === "razorpay" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="razorpay-test-secret">Test key secret</Label>
              <Input
                id="razorpay-test-secret"
                type="password"
                value={secret}
                autoComplete="off"
                onChange={(e) => setSecret(e.target.value)}
              />
            </div>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={pending || !key.trim()}>
              {pending && <ButtonSpinner />}
              Save test keys
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
