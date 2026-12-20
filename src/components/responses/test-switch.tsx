"use client";

import { countOf } from "@/lib/format/count";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FlaskConical } from "lucide-react";
import { clearTestResponsesAction } from "@/app/(form)/forms/[id]/(sections)/responses/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { cn } from "cn";

type Kind = "live" | "test" | "all";

/**
 * Live, Test or All (P3 spec 55): test responses are kept apart from
 * live ones, shown only when asked for, and cleared for good.
 */
export function TestSwitch({
  formId,
  kind,
  live,
  test: serverTest,
  hrefs,
  canClear,
}: {
  formId: string;
  kind: Kind;
  live: number;
  test: number;
  hrefs: Record<Kind, string>;
  canClear: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Cleared here: 0 at once, until the server's count moves (HF-123).
  const [clearedAt, setClearedAt] = useState<number | null>(null);
  const test = clearedAt !== null && serverTest === clearedAt ? 0 : serverTest;

  async function clear() {
    const ok = await confirmDialog({
      title: `Delete ${countOf(test, "test response")}?`,
      description: "Unfinished test responses go too. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await clearTestResponsesAction(formId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      // The same things the dialog counted, then the unfinished ones
      // (HF-123): "Deleted 2 test responses and 2 unfinished."
      const unfinished = result.deleted - result.finished;
      toast.success(
        `Deleted ${countOf(result.finished, "test response")}${
          unfinished > 0 ? ` and ${unfinished.toLocaleString("en-US")} unfinished` : ""
        }.`,
      );
      setClearedAt(test);
      router.push(hrefs.live);
      router.refresh();
    });
  }

  const tabs: [Kind, string, number | null][] = [
    ["live", "Live", live],
    ["test", "Test", test],
    ["all", "All", null],
  ];

  return (
    <div className="flex flex-col gap-2" data-testid="test-switch">
      <div className="flex flex-wrap items-center gap-2.5">
        <nav
          aria-label="Live or test responses"
          className="border-ink bg-card flex gap-0.5 rounded-[8px] border p-[3px] text-[13.5px] font-semibold"
        >
          {tabs.map(([id, label, count]) => (
            <Link
              key={id}
              href={hrefs[id]}
              scroll={false}
              aria-current={kind === id ? "page" : undefined}
              className={cn(
                "fc-focus flex items-center gap-1.5 rounded-[5px] px-3 py-[5px]",
                kind === id
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:bg-hover-wash hover:text-foreground",
              )}
            >
              {label}
              {count !== null && (
                <span className="tabular-nums opacity-80">{count.toLocaleString()}</span>
              )}
            </Link>
          ))}
        </nav>
        {canClear && test > 0 && (
          <Button variant="outline" size="sm" onClick={clear} disabled={pending}>
            {pending && <ButtonSpinner />}
            Clear test responses
          </Button>
        )}
      </div>
      {kind !== "live" && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-[13px]">
          <FlaskConical className="size-3.5 shrink-0" aria-hidden />
          Test responses don&apos;t count toward your plan&apos;s monthly responses, the
          form&apos;s limits or analytics. They&apos;re deleted after the days their test
          link keeps them.
        </p>
      )}
    </div>
  );
}

/** "Test · Draft r14 · Priya's checks" on a test response's row. */
export function TestChip({
  revision,
  linkName,
}: {
  revision: string | null;
  linkName: string | null;
}) {
  return (
    <span
      data-testid="test-tag"
      className="inline-flex items-center gap-1 rounded-full bg-[#fdf1d6] px-1.5 py-px text-[11px] font-bold text-[#7a4b00]"
      title={[revision, linkName].filter(Boolean).join(" · ") || undefined}
    >
      Test
      {revision && <span className="font-semibold">· {revision}</span>}
      {linkName && <span className="max-w-32 truncate font-semibold">· {linkName}</span>}
    </span>
  );
}
