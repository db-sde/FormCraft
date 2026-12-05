"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { showStaffError } from "../staff-error";
import { Card, SectionTitle, buttonClass } from "@/components/admin/ui";
import { sendSentryTestAction } from "../../actions";

/** Sends a test error to Sentry and shows the id to look for there. */
export function SentryTest({ configured }: { configured: boolean }) {
  const [pending, start] = useTransition();
  const [eventId, setEventId] = useState<string | null>(null);
  return (
    <Card
      as="section"
      aria-labelledby="error-reporting"
      className="flex flex-col gap-2 p-5"
    >
      <SectionTitle id="error-reporting" className="text-base">
        Error reporting
      </SectionTitle>
      <p className="text-sm text-[#3D4048]">
        {configured
          ? "Send a test error to check that Sentry receives them. It appears in Sentry's Issues as “SentryTestError”, tagged source: staff_portal."
          : "Sentry isn't set up: NEXT_PUBLIC_SENTRY_DSN is empty, so errors are only logged."}
      </p>
      {configured && (
        <div>
          <button
            type="button"
            className={buttonClass()}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await sendSentryTestAction();
                if (result.ok) {
                  setEventId(result.eventId);
                  toast.success("Test error sent to Sentry.");
                } else showStaffError(result);
              })
            }
          >
            {pending ? "Sending…" : "Send test error"}
          </button>
        </div>
      )}
      {eventId && (
        <p className="text-sm" role="status">
          Sent. In Sentry, search Issues for event id <code>{eventId}</code>.
        </p>
      )}
    </Card>
  );
}
