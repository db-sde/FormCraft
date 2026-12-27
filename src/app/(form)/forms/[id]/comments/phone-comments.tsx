"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AtSign, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { initialsOf } from "@/domains/coedit/rules";
import {
  CommentThreads,
  colourFor,
  useComments,
} from "@/components/builder/coedit/comments";
import { Face } from "@/components/builder/coedit/presence";
import { markMentionsReadAction, type CommentsBundle } from "../coedit-actions";
import { browserZone, formatDateTime } from "@/lib/time/format";

/**
 * Comments on one part, on a phone (P3 spec 50, screen m1): the mention
 * that brought them here, who is editing the part, its threads in large
 * type, and a reply box. Comments never reach the live form.
 */
export function PhoneComments({
  formId,
  formTitle,
  target,
  partLabel,
  bundle: initial,
  holder,
  mention,
  builderHref,
}: {
  formId: string;
  formTitle: string;
  target: string;
  partLabel: string;
  bundle: CommentsBundle;
  holder: { name: string; userId: string } | null;
  mention: { id: string; author: string; at: string } | null;
  builderHref: string | null;
}) {
  const { bundle, refresh } = useComments(formId, initial);
  const [mentionTime] = useState(() =>
    mention ? formatDateTime(mention.at, { ...browserZone(), style: "time" }) : null,
  );
  useEffect(() => {
    if (mention) void markMentionsReadAction([mention.id]).catch(() => undefined);
  }, [mention]);
  const where = partLabel.split(" · ")[0];

  return (
    <div
      className="bg-background flex min-h-dvh flex-col"
      data-testid="coedit-phone-comments"
    >
      <header className="bg-card shadow-card m-3 flex h-14 items-center gap-2 rounded-[18px] px-2">
        <Link
          href={builderHref ?? `/forms/${formId}/responses`}
          aria-label="Back"
          className="fc-focus grid size-10 place-items-center rounded-full"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-[16px] leading-tight font-bold">Comments</h1>
          <p className="text-muted-foreground truncate text-[12.5px]">{formTitle}</p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 px-3 pb-6">
        {mention && (
          <div
            role="status"
            className="bg-foreground text-background flex items-center gap-2.5 rounded-[12px] px-3.5 py-2.5 text-[13.5px]"
          >
            <AtSign className="size-4 shrink-0" />
            <span>
              <b>{mention.author}</b> mentioned you on {where}
              {mentionTime ? ` · ${mentionTime}` : ""}
            </span>
          </div>
        )}

        <section className="bg-card shadow-card flex flex-col gap-4 rounded-[18px] p-4">
          <h2 className="text-[16px] font-bold">{partLabel}</h2>
          {holder && (
            <div
              className="flex items-center gap-2.5 rounded-[12px] px-3 py-2 text-[13.5px]"
              style={{ background: `${colourFor(holder.userId)}14` }}
            >
              <Face
                person={{
                  initials: initialsOf(holder.name),
                  colour: colourFor(holder.userId),
                  name: holder.name,
                }}
                size={26}
              />
              <span>
                <b>{holder.name}</b> is editing{" "}
                {target.startsWith("q:") ? "this question" : "this part"}
              </span>
            </div>
          )}
          <CommentThreads
            formId={formId}
            target={target}
            bundle={bundle}
            onChanged={refresh}
            large
          />
        </section>

        <p className="text-muted-foreground text-center text-[12.5px]">
          Comments never show on the live form.
        </p>

        {builderHref && (
          <Button
            asChild
            variant="outline"
            className="h-11 self-center rounded-full px-5"
          >
            <Link href={builderHref}>
              <ExternalLink /> Open in builder
            </Link>
          </Button>
        )}
      </main>
    </div>
  );
}
