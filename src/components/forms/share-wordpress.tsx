"use client";

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { makeWordPressKeyAction } from "@/app/(form)/forms/[id]/(sections)/share/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/toast";
import { useCopy } from "./share-popover";

/** The shortcode for a form: its link, so it works without connecting. */
export function wordpressShortcode(formUrl: string): string {
  return `[haikuform form="${formUrl}" type="inline"]`;
}

/**
 * Share → WordPress (P1 spec 6, screen wp-03): install the plugin, an
 * optional read-forms key for picking forms from a list, and the
 * shortcode. The key is shown once; it's an ordinary API key, removable
 * in Settings → API.
 */
export function ShareWordPress({
  formUrl,
  customHost,
  allowlist,
  canMakeKey,
  wordpressImpressions,
}: {
  formUrl: string;
  /** The custom domain the form's link is on, if any. */
  customHost: string | null;
  /** The form's embed allowlist (null: any site). */
  allowlist: string[] | null;
  canMakeKey: boolean;
  /** Embed impressions from WordPress sites, last 30 days. */
  wordpressImpressions: number;
}) {
  const shortcode = wordpressShortcode(formUrl);
  const [copied, copy] = useCopy();
  const [site, setSite] = useState("");
  const [made, setMade] = useState<{ key: string; name: string } | null>(null);
  const [keyCopied, copyKey] = useCopy();
  const [pending, start] = useTransition();

  function makeKey() {
    start(async () => {
      const result = await makeWordPressKeyAction(site);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setMade({ key: result.key, name: result.name });
    });
  }

  return (
    <div className="flex flex-col gap-5" data-testid="share-wordpress">
      <p className="text-muted-foreground text-[13px]">
        Use the free Haikuform plugin, or paste the link on its own line in any post.
        {wordpressImpressions > 0 && (
          <>
            {" "}
            <b className="text-foreground">
              {wordpressImpressions.toLocaleString()}
            </b>{" "}
            embed impressions came from WordPress in the last 30 days.
          </>
        )}
      </p>
      <ol className="flex flex-col gap-5">
        <Step n={1} title="Install the plugin">
          In WordPress, go to Plugins → Add New and search for <b>Haikuform</b>. Install
          and activate it.
        </Step>
        <Step n={2} title="Connect it, so you can pick forms from a list (optional)">
          {made ? (
            <div className="flex flex-col gap-2">
              <div className="border-ink bg-field flex h-[42px] w-full max-w-[560px] items-center overflow-hidden rounded-sm border">
                <code
                  className="min-w-0 flex-1 truncate px-3 font-mono text-[13px]"
                  data-testid="wordpress-key"
                >
                  {made.key}
                </code>
                <button
                  type="button"
                  onClick={() => void copyKey(made.key)}
                  className="fc-focus border-ink bg-primary text-primary-foreground flex h-full shrink-0 items-center gap-1.5 border-l px-3.5 text-[13px] font-bold"
                >
                  {keyCopied ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {keyCopied ? "Copied" : "Copy key"}
                </button>
              </div>
              <p className="text-muted-foreground text-[13px]">
                Key “{made.name}” made. Copy it now: it won&apos;t be shown again. Paste
                it in WordPress under Settings → Haikuform. You can remove it in Settings
                → API.
              </p>
            </div>
          ) : canMakeKey ? (
            <div className="flex flex-col gap-2">
              <div className="flex max-w-[560px] flex-col gap-2 sm:flex-row">
                <Input
                  aria-label="Your WordPress site (optional)"
                  placeholder="Your site, e.g. kiranrealty.com (optional)"
                  value={site}
                  maxLength={200}
                  onChange={(e) => setSite(e.target.value)}
                  className="max-md:h-11 max-md:text-base"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={makeKey}
                  disabled={pending}
                  className="shrink-0 max-md:h-11"
                >
                  <KeyRound /> {pending ? "Making…" : "Make a key for WordPress"}
                </Button>
              </div>
              <p className="text-muted-foreground text-[13px]">
                Read forms only. Shown once. Paste it in WordPress under Settings →
                Haikuform.
              </p>
            </div>
          ) : (
            <p>Ask an owner or admin of this workspace to make a key for WordPress.</p>
          )}
        </Step>
        <Step n={3} title="Add the form to a page">
          <p>
            Add the <b>Haikuform form</b> block, or use this shortcode in a classic editor
            or page builder:
          </p>
          <div className="mt-2 flex max-w-[560px] flex-col gap-2">
            <pre
              className="overflow-auto rounded-sm bg-[#17181c] p-3 font-mono text-xs leading-[1.55] break-all whitespace-pre-wrap text-[#edebe7]"
              data-testid="wordpress-shortcode"
            >
              {shortcode}
            </pre>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start max-md:h-11"
              onClick={() => void copy(shortcode)}
            >
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy shortcode"}
            </Button>
          </div>
          <p className="text-muted-foreground mt-2 text-[13px]">
            Works without connecting. Change type to popup, slider, side_tab, full_page or
            button.
          </p>
        </Step>
      </ol>
      {customHost && (
        <p className="rounded-sm bg-[var(--alert-info-bg)] px-3.5 py-2.5 text-[13px]">
          This form uses your custom domain, so WordPress loads it from {customHost}.
          {allowlist
            ? " Your embed allowlist must include your WordPress site's domain."
            : ""}
        </p>
      )}
      {!customHost && allowlist && (
        <p className="rounded-sm bg-[var(--alert-info-bg)] px-3.5 py-2.5 text-[13px]">
          This form has an embed allowlist: add your WordPress site&apos;s domain to it
          below, or the form won&apos;t show there.
        </p>
      )}
    </div>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="border-ink flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <b>{title}</b>
        <div className="text-[13.5px]">{children}</div>
      </div>
    </li>
  );
}
