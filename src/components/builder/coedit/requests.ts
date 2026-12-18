import type { Command } from "@/domains/coedit/commands";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** The browser's calls to the co-editing routes (P3 spec 50). Never
 * throw: a lost connection is null (or "unknown", retried). */

export type LockView = {
  target: string;
  userId: string;
  name: string;
  sessionId: string;
  expiresAt: string;
};

export type JoinReply = {
  mode: "edit" | "view";
  message: string | null;
  token: string | null;
  tokenExpiresAt: number | null;
  coEditing: boolean;
  me: { userId: string; name: string };
  locks: LockView[];
};

export type LockReply =
  | { ok: true; expiresAt?: string }
  | {
      ok: false;
      code: "held" | "asked" | "not_held" | "forbidden" | "bad_target";
      holder?: string;
      handoverAt?: string;
    };

export type CommandsReply =
  | { ok: true; revision: number; schema?: FormSchemaV1 }
  | {
      ok: false;
      code: "held";
      target: string;
      targets: string[];
      conflict: boolean;
      holder: string;
      deleting: boolean;
      revision: number;
      schema: FormSchemaV1;
    }
  | {
      ok: false;
      code:
        "no_seat" | "invalid" | "rate_limited" | "not_found" | "forbidden" | "unknown";
      message: string;
    };

const TIMEOUT_MS = 20_000;

export async function coeditRequest<T>(
  formId: string,
  body: Record<string, unknown>,
): Promise<T | null> {
  try {
    const response = await fetch(`/api/forms/${formId}/coedit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** Leaving (tab closed, page left): the seat and this tab's locks go. */
export function leaveRequest(formId: string, sessionId: string) {
  void fetch(`/api/forms/${formId}/coedit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "leave", sessionId }),
    keepalive: true,
  }).catch(() => undefined);
}

export async function saveCommandsRequest(
  formId: string,
  body: {
    draftVersionId: string;
    baseRevision: number;
    sessionId: string;
    commands: Command[];
  },
): Promise<CommandsReply> {
  const failed: CommandsReply = {
    ok: false,
    code: "unknown",
    message: "Failed to save. Please try again.",
  };
  try {
    const response = await fetch(`/api/forms/${formId}/draft/commands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (response.status !== 200 && response.status !== 409) return failed;
    return (await response.json()) as CommandsReply;
  } catch {
    return failed;
  }
}
