"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { disconnectAccountAction } from "@/app/(dashboard)/settings/connection-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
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
import { toast } from "@/lib/toast";
import type { OAuthConnection } from "@/domains/connectors/workspace-connections";

/**
 * Settings → Connections: every account signed in from another app
 * (Google, Airtable, Salesforce…), with the forms using it and a way to
 * disconnect it (bug list HF-84).
 */
export function ConnectedAccounts({
  connections,
  isAdmin,
}: {
  connections: OAuthConnection[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState<OAuthConnection | null>(null);
  const [pending, start] = useTransition();

  function disconnect(connection: OAuthConnection) {
    start(async () => {
      const result = await disconnectAccountAction(connection.key);
      setAsking(null);
      if (result.ok) {
        toast.success(result.message ?? "Disconnected.");
        router.refresh();
      } else toast.error("Couldn't disconnect it.", { description: result.message });
    });
  }

  return (
    <SettingsSection
      title="Connected accounts"
      description="Accounts signed in from other apps, for forms to send responses to or read from."
    >
      {connections.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          None yet. Connect an app from a form&apos;s Integrations page.
        </p>
      ) : (
        <ul className="divide-border border-ink bg-card divide-y rounded-lg border">
          {connections.map((c) => (
            <li
              key={c.key}
              className="flex flex-wrap items-center gap-3 p-3.5"
              aria-label={c.name}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <b className="text-sm">
                  {c.name}
                  {c.needsReconnect && (
                    <span className="text-destructive ml-2 text-xs font-semibold">
                      Needs reconnecting
                    </span>
                  )}
                </b>
                {c.account && (
                  <span className="text-muted-foreground text-[13px]">{c.account}</span>
                )}
                <span className="text-muted-foreground text-[13px]">
                  {c.forms.length === 0
                    ? "No forms use it."
                    : `Used by ${c.forms.map((f) => f.title).join(", ")}`}
                </span>
              </div>
              {isAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAsking(c)}
                >
                  Disconnect
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!isAdmin && connections.length > 0 && (
        <p className="text-muted-foreground mt-2 text-xs">
          Only the owner and admins can disconnect accounts.
        </p>
      )}
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {asking?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {asking && asking.forms.length > 0
                ? `${asking.forms.length === 1 ? "1 form stops" : `${asking.forms.length} forms stop`} sending to it and will show Reconnect. Responses are still saved in Haikuform. The owner and admins get an email.`
                : "Haikuform forgets this account and asks the app to cancel its access."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                if (asking) disconnect(asking);
              }}
            >
              {pending && <ButtonSpinner />} Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
