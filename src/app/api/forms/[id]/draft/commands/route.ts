import type { NextRequest } from "next/server";
import { z } from "zod";
import { commitCommands } from "@/domains/coedit/server";
import type { Command } from "@/domains/coedit/commands";
import { coeditContext, json, SessionId } from "../../coedit/context";

const Id = z.string().min(1).max(100);
const CommandSchema = z.union([
  z.object({
    target: z
      .string()
      .min(1)
      .max(120)
      .refine((t) => t !== "structure"),
    op: z.literal("set"),
    value: z.unknown(),
    // Where a new or moved logic rule goes.
    after: Id.nullable().optional(),
  }),
  z.object({
    target: z
      .string()
      .min(1)
      .max(120)
      .refine((t) => t !== "structure"),
    op: z.literal("unset"),
  }),
  z.object({
    target: z.literal("structure"),
    op: z.literal("add"),
    kind: z.enum(["q", "ending"]),
    id: Id,
    after: Id.nullable(),
    value: z.unknown(),
  }),
  z.object({
    target: z.literal("structure"),
    op: z.literal("delete"),
    kind: z.enum(["q", "ending"]),
    id: Id,
  }),
  z.object({
    target: z.literal("structure"),
    op: z.literal("move"),
    kind: z.enum(["q", "ending"]),
    id: Id,
    after: Id.nullable(),
  }),
]);

const Body = z.object({
  draftVersionId: z.string().uuid(),
  baseRevision: z.number().int().min(0),
  sessionId: SessionId,
  commands: z.array(CommandSchema).min(1).max(600),
});

/**
 * The builder's save while co-editing (P3 spec 50): the parts changed
 * since the draft this tab last had, merged onto the stored draft with
 * each part's lock checked in the same transaction. 200 JSON for every
 * outcome but a bad request, a missing session and a lock someone else
 * holds (409, with the stored draft so the tab can keep it).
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
  const result = await commitCommands(ctx.admin, ctx.supabase, {
    formId: ctx.formId,
    workspaceId: ctx.workspaceId,
    draftVersionId: body.data.draftVersionId,
    userId: ctx.userId,
    sessionId: body.data.sessionId,
    baseRevision: body.data.baseRevision,
    commands: body.data.commands as Command[],
  });
  return json(result, !result.ok && result.code === "held" ? 409 : 200);
}
