import * as Sentry from "@sentry/nextjs";
import { currentRequestId } from "@/lib/http/request-id";

/**
 * Reports an error that was handled on purpose — a background step after
 * a submit, a provider call — so it isn't lost: one structured log line
 * (operation, outcome, ids) and, when Sentry is configured, an event
 * tagged the same way. Ids only; never answers, emails or secrets.
 */
export function reportError(
  error: unknown,
  context: {
    operation: string;
    responseId?: string;
    formId?: string;
    workspaceId?: string;
  },
): void {
  // Supabase and provider errors are plain objects with a message, not
  // Errors: say what they say, not "[object Object]".
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  // With the request it happened in (foundations §1), so the line, the
  // Sentry event and the X-Request-Id the caller saw can be matched.
  void currentRequestId().then((requestId) => {
    console.error(
      JSON.stringify({
        level: "error",
        operation: context.operation,
        outcome: "failed",
        requestId,
        responseId: context.responseId,
        formId: context.formId,
        workspaceId: context.workspaceId,
        message: message.slice(0, 500),
      }),
    );
    try {
      Sentry.captureException(error, {
        tags: {
          operation: context.operation,
          ...(requestId ? { requestId } : {}),
          ...(context.responseId ? { responseId: context.responseId } : {}),
          ...(context.formId ? { formId: context.formId } : {}),
          ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}),
        },
      });
    } catch {
      // Reporting must never throw.
    }
  });
}
