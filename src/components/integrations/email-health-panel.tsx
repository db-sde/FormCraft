"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Send } from "lucide-react";
import type { EmailHealth } from "@/domains/notifications/health";
import {
  resendSkippedNotificationsAction,
  sendTestEmailAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/notification-actions";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { cn } from "cn";

/**
 * Whether new-response emails are going out (other screens §3), from
 * the server's own record: what's wrong in plain words, how to check
 * ("Send test email", only once there's a sender), the ones that were
 * skipped, and a way to send those again once email works.
 */
export function EmailHealthPanel({
  formId,
  health,
  configured,
  ownerEmail,
}: {
  formId: string;
  health: EmailHealth;
  configured: boolean;
  ownerEmail: string;
}) {
  const router = useRouter();
  const [testing, startTest] = useTransition();
  const [resending, startResend] = useTransition();
  const sending = health.state === "sending";
  const off = health.state === "off";

  const sendTest = () =>
    startTest(async () => {
      const result = await sendTestEmailAction(formId);
      if (result.ok) {
        toast.success("Test email sent.", {
          description: ownerEmail ? `Check ${ownerEmail}.` : undefined,
        });
      } else {
        toast.error("Couldn't send the test email.", { description: result.message });
      }
    });

  const resend = () =>
    startResend(async () => {
      const result = await resendSkippedNotificationsAction(formId);
      if (result.sent > 0) {
        toast.success(
          result.sent === 1
            ? "1 notification sent."
            : `${result.sent} notifications sent.`,
          result.failed
            ? { description: `${result.failed} still couldn't go.` }
            : undefined,
        );
        router.refresh();
      } else {
        toast.error("Nothing was sent.", {
          description: result.message ?? "Try the test email first.",
        });
      }
    });

  return (
    <section
      aria-label="Email status"
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-3.5 text-[13.5px]",
        sending || off
          ? "border-ink bg-card"
          : "border-[var(--alert-error-border)] bg-[var(--alert-error-bg)]",
      )}
    >
      <div className="flex items-start gap-2.5">
        {sending ? (
          <CircleCheck className="mt-0.5 size-[17px] shrink-0 text-[var(--chip-live-fg)]" />
        ) : (
          <CircleAlert
            className={cn(
              "mt-0.5 size-[17px] shrink-0",
              off ? "text-muted-foreground" : "text-destructive",
            )}
          />
        )}
        <div className="flex flex-col gap-1">
          <b>{sending ? "Sending" : off ? "Off" : "Not sending"}</b>
          <span className="text-muted-foreground">
            {sending
              ? health.lastSentAt
                ? "New-response emails are going out."
                : "Nothing to send yet. The first one goes with the next response."
              : off
                ? "Turn on “Email me about new responses” below to get them."
                : health.state === "not_set_up"
                  ? "Email isn't set up on this site yet (the email provider's key is missing). Every response is still saved, and the emails go once it's fixed."
                  : `${(health.lastError ?? "The email service refused the last one").replace(/\.$/, "")}. Every response is still saved, and the email is tried again.`}
          </span>
          <span className="text-muted-foreground text-xs">
            {health.lastSentAt ? (
              <>
                Last email sent <LocalTime variant="day" iso={health.lastSentAt} />
              </>
            ) : (
              "No email sent yet"
            )}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="font-semibold max-md:h-11"
          disabled={!configured || testing}
          onClick={sendTest}
          title={configured ? undefined : "There's no sender yet"}
        >
          <Send />
          {testing ? "Sending…" : "Send a test email"}
        </Button>
        {!configured && (
          <span className="text-muted-foreground text-xs">
            Available once email is set up.
          </span>
        )}
      </div>

      {health.skipped.length > 0 && (
        <div className="border-border flex flex-col gap-2 border-t pt-3">
          <b className="text-[13px]">
            {health.skipped.length === 1
              ? "1 notification didn't go"
              : `${health.skipped.length} notifications didn't go`}
          </b>
          <ul className="flex flex-col gap-1">
            {health.skipped.slice(0, 5).map((s) => (
              <li
                key={s.responseId}
                className="flex flex-wrap items-center gap-x-2.5 text-[13px]"
              >
                <span className="text-muted-foreground md:w-[150px]">
                  <LocalTime variant="day" iso={s.at} />
                </span>
                <Link
                  href={`/forms/${formId}/responses/${s.responseId}`}
                  className="font-semibold underline underline-offset-2"
                >
                  Open response
                </Link>
                <span className="text-muted-foreground">
                  {s.outcome === "failed" ? "Failed" : "In the daily summary"}
                  {s.reason ? `: ${s.reason}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {sending || health.state === "failing" ? (
            <Button
              size="sm"
              variant="outline"
              className="self-start font-semibold max-md:h-11"
              disabled={resending || !configured}
              onClick={resend}
            >
              {resending
                ? "Sending…"
                : `Send ${health.skipped.length === 1 ? "it" : "them"} again`}
            </Button>
          ) : (
            <span className="text-muted-foreground text-xs">
              Once email works you can resend them here, or from the Responses table.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
