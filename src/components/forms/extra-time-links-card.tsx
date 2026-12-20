"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import {
  createExtraTimeLinkAction,
  revokeExtraTimeLinkAction,
} from "@/app/(form)/forms/[id]/(sections)/share/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LocalTime } from "@/components/local-time";
import { EXTRA_FACTORS, factorText, type ExtraFactor } from "@/domains/quiz/timer";
import { toast } from "@/lib/toast";
import { useLiveList } from "@/components/shared/use-live-list";

export type ExtraTimeLinkItem = {
  id: string;
  label: string;
  factor: number;
  createdAt: string;
  usedAt: string | null;
};

/**
 * Extra-time links (P3 spec 49, Pro), on Share: a link for a named
 * person ("Farah Qureshi · 2x") that gives one attempt more time. Its
 * address is shown once, when it's made; only its hash is kept.
 */
export function ExtraTimeLinksCard({
  formId,
  links: serverLinks,
  formUrl,
  defaultFactor,
  max,
}: {
  formId: string;
  links: ExtraTimeLinkItem[];
  /** The form's address, without the token. */
  formUrl: string;
  defaultFactor: ExtraFactor;
  max: number;
}) {
  const router = useRouter();
  // The count and list change with the action's answer (HF-123).
  const { list: links, add, remove } = useLiveList(serverLinks);
  const [pending, start] = useTransition();
  const [label, setLabel] = useState("");
  const [factor, setFactor] = useState<ExtraFactor>(defaultFactor);
  const [made, setMade] = useState<{ label: string; url: string } | null>(null);
  const full = links.length >= max;

  function create() {
    start(async () => {
      const result = await createExtraTimeLinkAction(formId, { label, factor });
      if (!result.ok) return void toast.error(result.message);
      const url = new URL(formUrl);
      url.searchParams.set("xt", result.token);
      if (result.id)
        add({
          id: result.id,
          label: label.trim(),
          factor,
          createdAt: new Date().toISOString(),
          usedAt: null,
        });
      setMade({ label: `${label.trim()} · ${factorText(factor)}`, url: url.toString() });
      setLabel("");
      router.refresh();
    });
  }

  async function revoke(link: ExtraTimeLinkItem) {
    const ok = await confirmDialog({
      title: `Revoke the link for ${link.label}?`,
      description: link.usedAt
        ? "It was already used. Revoking only removes it from this list."
        : "The link stops working at once.",
      confirmLabel: "Revoke",
      destructive: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await revokeExtraTimeLinkAction(formId, link.id);
      if (!result.ok) return void toast.error(result.message);
      remove(link.id);
      toast.success("Link revoked.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4" data-testid="extra-time-links">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (label.trim() && !full) create();
        }}
      >
        <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <Label htmlFor="extra-time-name">Person&apos;s name</Label>
          <Input
            id="extra-time-name"
            value={label}
            maxLength={80}
            placeholder="Farah Qureshi"
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Extra time</Label>
          <Select
            value={String(factor)}
            onValueChange={(v) => setFactor(Number(v) as ExtraFactor)}
          >
            <SelectTrigger aria-label="Extra time" className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXTRA_FACTORS.map((f) => (
                <SelectItem key={f} value={String(f)}>
                  {factorText(f)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="submit"
          size="sm"
          className="h-9"
          disabled={pending || !label.trim() || full}
          title={full ? "Revoke a link to make another." : undefined}
        >
          {pending ? <ButtonSpinner /> : <Plus />}
          Make link
        </Button>
        <span className="text-muted-foreground ml-auto text-[13px] tabular-nums">
          {links.length} of {max}
        </span>
      </form>

      {made && (
        <div className="bg-muted flex flex-col gap-1.5 rounded-sm px-3 py-2.5">
          <div className="text-[13px]">
            <b>{made.label}</b>: copy it now. For safety it isn&apos;t shown again. It
            works for one attempt.
          </div>
          <div className="flex items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate text-[12.5px]"
              data-testid="extra-time-link-url"
            >
              {made.url}
            </code>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(made.url);
                toast.success("Link copied.");
              }}
            >
              <Copy /> Copy
            </Button>
          </div>
        </div>
      )}

      {links.length > 0 && (
        <table className="w-full text-[13.5px]">
          <thead>
            <tr className="text-muted-foreground text-left text-[12px]">
              <th className="py-1.5 font-semibold">For</th>
              <th className="py-1.5 font-semibold">Extra time</th>
              <th className="py-1.5 font-semibold">Used</th>
              <th className="py-1.5" />
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id} className="border-border border-t">
                <td className="py-2">
                  <div className="font-semibold">{link.label}</div>
                  <div className="text-muted-foreground text-[12px]">
                    Made <LocalTime iso={link.createdAt} variant="day" />
                  </div>
                </td>
                <td className="py-2 tabular-nums">{factorText(link.factor)}</td>
                <td className="py-2">
                  {link.usedAt ? (
                    <LocalTime iso={link.usedAt} variant="day" />
                  ) : (
                    "Not yet"
                  )}
                </td>
                <td className="py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => revoke(link)}
                  >
                    Revoke
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
