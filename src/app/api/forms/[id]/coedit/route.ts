import type { NextRequest } from "next/server";
import { z } from "zod";
import { mintChannelToken } from "@/domains/coedit/token";
import { currentLocks, lockPart, namesFor, takeSeat } from "@/domains/coedit/server";
import { fullMessage } from "@/domains/coedit/rules";
import { coeditContext, json, SessionId } from "./context";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join"), sessionId: SessionId }),
  z.object({ action: z.literal("heartbeat"), sessionId: SessionId }),
  z.object({ action: z.literal("leave"), sessionId: SessionId }),
  z.object({
    action: z.literal("lock"),
    sessionId: SessionId,
    target: z.string().min(1).max(120),
    lock: z.enum(["take", "renew", "release", "ask", "handover", "keep"]),
  }),
]);

/**
 * Co-editing in the builder (P3 spec 50): a tab joins (a seat, the
 * channel token, the locks held now), keeps its seat and token fresh
 * every 10 seconds, leaves, and takes, renews, releases, asks for or
 * hands over a part's lock. Always JSON.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const ctx = await coeditContext(request, id);
  if (ctx instanceof Response) return ctx;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ message: "Bad request." }, 400);
  const { admin, formId, userId, entitlements } = ctx;
  const coEditing = entitlements.co_editing;
  const input = body.data;

  if (input.action === "leave") {
    await takeSeat(admin, {
      formId,
      userId,
      sessionId: input.sessionId,
      coEditing,
      release: true,
    });
    return json({ ok: true });
  }

  if (input.action === "lock") {
    const result = await lockPart(admin, {
      formId,
      userId,
      sessionId: input.sessionId,
      target: input.target,
      action: input.lock,
    });
    return json(result);
  }

  const seat = await takeSeat(admin, {
    formId,
    userId,
    sessionId: input.sessionId,
    coEditing,
  });
  const channel = mintChannelToken(formId, userId);
  const base = {
    mode: seat.ok ? ("edit" as const) : ("view" as const),
    message: seat.ok ? null : fullMessage(seat.limit),
    token: channel?.token ?? null,
    tokenExpiresAt: channel?.expiresAt ?? null,
    coEditing,
  };
  if (input.action === "heartbeat") return json(base);
  const [locks, names] = await Promise.all([
    currentLocks(admin, formId),
    namesFor(admin, [userId]),
  ]);
  return json({
    ...base,
    me: { userId, name: names.get(userId) ?? "You" },
    locks,
  });
}
