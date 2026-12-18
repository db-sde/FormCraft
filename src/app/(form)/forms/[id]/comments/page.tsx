import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDraftForEdit } from "@/domains/forms";
import { currentLocks } from "@/domains/coedit/server";
import { targetLabel } from "@/domains/coedit/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadFormForPage } from "../load-form";
import { listCommentsAction, myMentionsAction } from "../coedit-actions";
import { PhoneComments } from "./phone-comments";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `Comments · ${form.title}` };
}

const TARGET = /^(q:|ending:)[A-Za-z0-9_-]{1,100}$|^design$/;

/**
 * Comments on one part of a form, on a phone (P3 spec 50, screen m1):
 * where the mention email and the bell lead. Who is editing the part,
 * its threads, a reply box, Resolve, and a way into the builder.
 */
export default async function FormCommentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ target?: string; mention?: string }>;
}) {
  const { id } = await params;
  const { target: asked, mention } = await searchParams;
  const { supabase, workspace, form, viewOnly } = await loadFormForPage(id);
  const draft = await getDraftForEdit(supabase, id, workspace.id);
  if (!draft) notFound();
  const target =
    asked && TARGET.test(asked)
      ? asked
      : draft.schema.questions[0]
        ? `q:${draft.schema.questions[0].id}`
        : "design";

  const [bundle, locks, mentions] = await Promise.all([
    listCommentsAction(id),
    currentLocks(createAdminClient(), id),
    mention ? myMentionsAction() : Promise.resolve(null),
  ]);
  if (!bundle.ok) notFound();
  const lock = locks.find((l) => l.target === target || l.target === "*") ?? null;
  const mentioned = mentions?.mentions.find((m) => m.id === mention && m.formId === id);
  const questionId = target.startsWith("q:") ? target.slice(2) : null;

  return (
    <PhoneComments
      formId={id}
      formTitle={form.title}
      target={target}
      partLabel={targetLabel(target, draft.schema)}
      bundle={bundle}
      holder={lock ? { name: lock.name, userId: lock.userId } : null}
      mention={
        mentioned
          ? { id: mentioned.id, author: mentioned.author, at: mentioned.createdAt }
          : null
      }
      builderHref={
        viewOnly
          ? null
          : questionId
            ? `/forms/${id}?question=${encodeURIComponent(questionId)}`
            : `/forms/${id}`
      }
    />
  );
}
