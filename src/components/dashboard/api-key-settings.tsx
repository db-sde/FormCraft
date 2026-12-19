"use client";

import { confirmDialog } from "@/components/ui/confirm";

import { useRef, useState, useTransition } from "react";
import { Copy, Trash2 } from "lucide-react";
import {
  createApiKeyAction,
  revokeApiKeyAction,
} from "@/app/(dashboard)/settings/api-key-actions";
import type { ApiKeySummary } from "@/domains/api/keys";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/toast";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { LocalTime } from "@/components/local-time";

/** Settings → API: keys for the API, and Zapier/Make steps that call it (Business). */
export function ApiKeySettings({
  keys,
  allowed,
  isAdmin,
  appUrl,
  agencyHome = false,
}: {
  keys: ApiKeySummary[];
  allowed: boolean;
  isAdmin: boolean;
  appUrl: string;
  /** An agency's own workspace: keys may list its workspaces (P1 spec 1). */
  agencyHome?: boolean;
}) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([
    "forms:read",
    "responses:read",
    "hooks:write",
  ]);
  const [created, setCreated] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // One key per click: a quick second click lands before the button is
  // disabled (QA FC17-04).
  const creating = useRef(false);

  return (
    <>
      <SettingsSection
        title="API keys"
        description={
          allowed
            ? "For your own code, or a Zapier or Make step that calls the API. A key can read this workspace's forms and responses and subscribe to new responses. Haikuform isn't in the Zapier or Make app directories yet: to send responses there now, paste a Zapier “Catch Hook” or Make “Custom webhook” URL into a form's Webhooks."
            : notOnPlanMessage("api_access")
        }
        last={keys.length === 0 && !created}
      >
        {allowed && isAdmin && (
          <form
            className="flex flex-col flex-wrap gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (creating.current) return;
              creating.current = true;
              // A new create closes the last key's panel, so a refusal
              // never shows beside an older key (QA FC24-14).
              setCreated(null);
              start(async () => {
                try {
                  const result = await createApiKeyAction(name, scopes as never);
                  if (result.ok && result.key) {
                    setCreated(result.key);
                    setName("");
                    toast.success("Key created. Copy it now: it's shown only once.");
                  } else if (!result.ok) toast.error(result.message);
                } finally {
                  creating.current = false;
                }
              });
            }}
          >
            <Input
              aria-label="Key name"
              required
              value={name}
              maxLength={80}
              placeholder="Zapier"
              onChange={(e) => setName(e.target.value)}
              className="h-[38px] flex-1"
            />
            <fieldset className="flex flex-wrap items-center gap-3 text-[13px]">
              <legend className="sr-only">What the key can do</legend>
              {[
                ["forms:read", "Read forms"],
                ["responses:read", "Read responses"],
                ["hooks:write", "Subscribe to responses"],
                ["forms:write", "Archive, restore and delete forms"],
                ["responses:write", "Delete responses"],
                ...(agencyHome ? [["agency:read", "Read agency workspaces"]] : []),
              ].map(([scope, label]) => (
                <label key={scope} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope)}
                    onChange={(e) =>
                      setScopes(
                        e.target.checked
                          ? [...scopes, scope]
                          : scopes.filter((s) => s !== scope),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <Button
              type="submit"
              disabled={pending || !name.trim() || scopes.length === 0}
            >
              {pending && <ButtonSpinner />}
              Create key
            </Button>
          </form>
        )}
        {created && (
          <div className="flex flex-col gap-2 rounded-sm border border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] p-3 text-[13px] text-[var(--alert-success-fg)]">
            <b>Copy your key now — it won&apos;t be shown again.</b>
            <div className="flex items-center gap-2">
              <code
                className="min-w-0 flex-1 truncate font-mono"
                data-testid="new-api-key"
              >
                {created}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(created);
                  toast.success("Copied.");
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
            <span>
              Base URL: <code className="font-mono wrap-anywhere">{appUrl}/api/v1</code> ·
              send it as <code className="font-mono">Authorization: Bearer …</code>
            </span>
          </div>
        )}
      </SettingsSection>
      {keys.length > 0 && (
        <SettingsSection title="Keys in use" last>
          <ul className="flex flex-col gap-1.5">
            {keys.map((k) => (
              <li
                key={k.id}
                className="bg-background flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm px-3 py-2 text-sm"
              >
                <b className="min-w-0 flex-1 truncate">{k.name}</b>
                <code className="text-muted-foreground font-mono text-[12.5px]">
                  {k.prefix}…
                </code>
                <span className="text-muted-foreground text-[12.5px]">
                  {k.lastUsedAt ? (
                    <>
                      Used <LocalTime iso={k.lastUsedAt} variant="dayMonth" />
                    </>
                  ) : (
                    "Never used"
                  )}
                </span>
                {isAdmin && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Revoke ${k.name}`}
                    disabled={pending}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Revoke “${k.name}”? Anything using it stops working.`,
                          confirmLabel: "Revoke",
                          destructive: true,
                        })
                      ) {
                        start(async () => {
                          const result = await revokeApiKeyAction(k.id);
                          if (result.ok) toast.success("Key revoked.");
                          else toast.error(result.message);
                        });
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
    </>
  );
}
