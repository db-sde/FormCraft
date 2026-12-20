"use client";

import { countOf } from "@/lib/format/count";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, Link2, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PlanBadge } from "@/components/shared/plan-badge";
import { minimumPlan } from "@/domains/billing/entitlements";
import { cn } from "@/lib/utils";
import { IMPORT_TOOLS, TOOLS, type ImportTool } from "@/domains/importers/tools";
import { MAX_FORMS_PER_IMPORT } from "@/domains/importers/rules";
import type { SourceFormSummary } from "@/domains/importers/adapters";
import {
  importLinkAction,
  listSourceFormsAction,
  startImportAction,
} from "@/app/(dashboard)/imports/actions";

/**
 * "Import from another tool" (P3 spec 60, screens imp-01 and imp-m1):
 * pick a tool, paste a token or a public link, tick forms, import. The
 * token stays in this component's memory only until it's sent; it's
 * never saved in the browser.
 */

export function ToolBadge({ tool, size = 36 }: { tool: ImportTool; size?: number }) {
  const info = TOOLS[tool];
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-[9px] font-bold tracking-[-0.02em] text-white"
      style={{
        width: size,
        height: size,
        background: info.color,
        fontSize: size >= 36 ? 13 : 12,
      }}
    >
      {info.initials}
    </span>
  );
}

const count = (n: number | null) => (n === null ? null : n.toLocaleString("en"));

export function ImportChooser({
  canEdit,
  allowResponses,
  allowSync,
}: {
  canEdit: boolean;
  allowResponses: boolean;
  allowSync: boolean;
}) {
  const router = useRouter();
  const [tool, setTool] = useState<ImportTool | null>(null);
  const [token, setToken] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [region, setRegion] = useState<"us" | "eu">("us");
  const [url, setUrl] = useState("");
  const [forms, setForms] = useState<SourceFormSummary[] | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [includeResponses, setIncludeResponses] = useState(allowResponses);
  const [sync, setSync] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const info = tool ? TOOLS[tool] : null;

  const pick = (next: ImportTool) => {
    setTool(next);
    setToken("");
    setSubdomain("");
    setRegion("us");
    setUrl("");
    setForms(null);
    setTicked([]);
    setSync(false);
    setMessage(null);
  };

  const credentials = () => ({
    tool,
    token,
    ...(info?.subdomain ? { subdomain } : {}),
    ...(info?.regions ? { region } : {}),
  });

  const check = () =>
    start(async () => {
      setMessage(null);
      const result = await listSourceFormsAction(credentials());
      if (!result.ok) {
        setMessage(result.message);
        setForms(null);
        return;
      }
      setForms(result.forms);
      setTicked([]);
    });

  const importForms = () =>
    start(async () => {
      setMessage(null);
      const chosen = (forms ?? []).filter((f) => ticked.includes(f.id));
      const result = await startImportAction({
        ...credentials(),
        forms: chosen.map((f) => ({ id: f.id, name: f.name })),
        includeResponses: includeResponses && allowResponses,
        sync: sync && allowSync,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      // Forget the token as soon as it's been sent.
      setToken("");
      router.push(`/imports/${result.firstId}`);
    });

  const importLink = () =>
    start(async () => {
      if (tool !== "google_forms" && tool !== "microsoft_forms") return;
      setMessage(null);
      const result = await importLinkAction({ tool, url });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.push(`/imports/${result.importId}`);
    });

  const toggle = (id: string) =>
    setTicked((list) =>
      list.includes(id)
        ? list.filter((x) => x !== id)
        : list.length >= MAX_FORMS_PER_IMPORT
          ? list
          : [...list, id],
    );
  const tickedResponses = (forms ?? [])
    .filter((f) => ticked.includes(f.id))
    .reduce<number | null>(
      (sum, f) => (sum === null || f.responses === null ? null : sum + f.responses),
      0,
    );

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div
          role="radiogroup"
          aria-label="Tool to import from"
          className="grid grid-cols-2 gap-2.5 md:grid-cols-4"
        >
          {IMPORT_TOOLS.map((id) => {
            const t = TOOLS[id];
            const on = tool === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!canEdit}
                onClick={() => pick(id)}
                className={cn(
                  "fc-focus bg-card flex min-h-[118px] flex-col gap-2 rounded-[14px] border p-3.5 text-left disabled:opacity-60",
                  on
                    ? "border-primary ring-primary bg-[var(--chip-progress-bg)] ring-1"
                    : "border-input",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <ToolBadge tool={id} />
                  <b className="text-[14.5px]">{t.name}</b>
                </span>
                <span className="text-muted-foreground text-[13px] leading-snug">
                  {t.access === "link" ? "Public link" : t.credentialLabel}
                </span>
                <span className="text-muted-foreground mt-auto text-[13px]">
                  {t.brings}
                </span>
              </button>
            );
          })}
        </div>
        <div className="bg-card border-input flex flex-col gap-2 rounded-lg border px-4 py-3.5">
          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
            What comes across
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[
              "Questions and pages",
              "Welcome and endings",
              "Hidden fields",
              "Logic where it maps",
            ].map((label) => (
              <span
                key={label}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-live-bg)] px-2.5 py-1 text-[12.5px] font-semibold text-[var(--chip-live-fg)]"
              >
                <Check className="size-3.5" /> {label}
              </span>
            ))}
            <span className="border-input text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px]">
              Past responses: API tools only
              {!allowResponses && (
                <PlanBadge plan={minimumPlan("import_responses") ?? "Starter"} />
              )}
            </span>
          </div>
          <p className="text-muted-foreground text-[13px]">
            Anything that can&apos;t come across is listed on the review page after the
            import, with the reason. New forms start unpublished.
          </p>
        </div>
      </div>

      {info && tool && (
        <section
          aria-label={`Import from ${info.name}`}
          className="bg-card border-input flex w-full flex-col gap-3 rounded-lg border px-5 py-[18px] lg:w-[430px] lg:flex-none"
        >
          <div className="flex items-center gap-2.5">
            <ToolBadge tool={tool} size={32} />
            <b className="text-base">Import from {info.name}</b>
            <span className="grow" />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={() => setTool(null)}
            >
              <X />
            </Button>
          </div>

          {info.access === "link" ? (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="text-[15px] font-bold">{info.credentialLabel}</span>
                <Input
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  value={url}
                  maxLength={2000}
                  placeholder={info.placeholder}
                  onChange={(e) => setUrl(e.target.value)}
                  className="font-mono"
                />
              </label>
              <Steps steps={info.steps} />
              <p className="text-muted-foreground rounded-md bg-[var(--chip-progress-bg)] px-3 py-2 text-[13px]">
                Past responses can&apos;t be imported from a public link. Export them from{" "}
                {info.name} if you need them.
              </p>
              {message && <Problem text={message} />}
              <Button
                disabled={!canEdit || pending || url.trim() === ""}
                onClick={importLink}
                className="justify-center"
              >
                <Link2 /> {pending ? "Importing…" : "Import form"}
              </Button>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="text-[15px] font-bold">{info.credentialLabel}</span>
                <Input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={token}
                  maxLength={2000}
                  placeholder={info.placeholder}
                  onChange={(e) => setToken(e.target.value)}
                  className="font-mono"
                />
                {info.scopes && (
                  <span className="text-muted-foreground text-[12.5px]">
                    {info.scopes}
                  </span>
                )}
              </label>
              {info.subdomain && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-[15px] font-bold">{info.subdomain.label}</span>
                  <Input
                    type="text"
                    autoComplete="off"
                    value={subdomain}
                    maxLength={63}
                    placeholder={info.subdomain.placeholder}
                    onChange={(e) => setSubdomain(e.target.value)}
                  />
                </label>
              )}
              {info.regions && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-[15px] font-bold">Account region</span>
                  <select
                    className="border-input bg-card h-10 rounded-md border px-3 text-[14px]"
                    value={region}
                    onChange={(e) => setRegion(e.target.value as "us" | "eu")}
                  >
                    {info.regions.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Steps steps={info.steps} />
              <p className="flex items-start gap-2 rounded-md bg-[var(--chip-progress-bg)] px-3 py-2 text-[13px]">
                <Lock className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  We use your token once for this import and don&apos;t keep it. Tick
                  &ldquo;Keep bringing in new responses&rdquo; if you want us to keep it,
                  encrypted, until you stop.
                  {info.revoke && (
                    <span className="text-muted-foreground block pt-1">
                      Afterwards: {info.revoke}
                    </span>
                  )}
                </span>
              </p>
              {message && <Problem text={message} />}
              {forms === null ? (
                <Button
                  disabled={!canEdit || pending || token.trim() === ""}
                  onClick={check}
                  className="justify-center"
                >
                  <KeyRound /> {pending ? "Checking…" : "Check and list my forms"}
                </Button>
              ) : (
                <>
                  <div className="flex items-center">
                    <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                      Your forms · {forms.length}
                    </span>
                    <span className="grow" />
                    <span className="text-muted-foreground text-[12.5px]">
                      {ticked.length} ticked, up to {MAX_FORMS_PER_IMPORT}
                    </span>
                  </div>
                  {forms.length === 0 ? (
                    <p className="text-muted-foreground text-[13.5px]">
                      No forms in this account.
                    </p>
                  ) : (
                    <ul className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto">
                      {forms.map((f) => {
                        const on = ticked.includes(f.id);
                        const meta = [
                          f.questions !== null ? countOf(f.questions, "question") : null,
                          f.responses !== null ? countOf(f.responses, "response") : null,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <li key={f.id}>
                            <label
                              className={cn(
                                "flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13.5px]",
                                on && "bg-muted",
                              )}
                            >
                              <input
                                type="checkbox"
                                className="accent-primary size-4"
                                checked={on}
                                onChange={() => toggle(f.id)}
                                disabled={!on && ticked.length >= MAX_FORMS_PER_IMPORT}
                              />
                              <span className="min-w-0 grow">
                                <b className="block truncate">{f.name}</b>
                                {meta && (
                                  <span className="text-muted-foreground text-[12.5px]">
                                    {meta}
                                  </span>
                                )}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <label className="flex items-center gap-2.5 text-[14px]">
                    <Switch
                      checked={includeResponses && allowResponses}
                      disabled={!allowResponses}
                      onCheckedChange={setIncludeResponses}
                    />
                    <span className="grow">Include past responses</span>
                    {allowResponses ? (
                      tickedResponses !== null &&
                      ticked.length > 0 && (
                        <span className="text-muted-foreground text-[12.5px]">
                          {count(tickedResponses)} responses
                        </span>
                      )
                    ) : (
                      <PlanChip>STARTER</PlanChip>
                    )}
                  </label>
                  <label className="flex items-center gap-2.5 text-[14px]">
                    <Switch
                      checked={sync && allowSync}
                      disabled={!allowSync}
                      onCheckedChange={setSync}
                    />
                    <span className="grow">Keep bringing in new responses</span>
                    {!allowSync && <PlanChip>PRO</PlanChip>}
                  </label>
                  {sync && allowSync && (
                    <p className="text-muted-foreground text-[12.5px]">
                      Every 15 minutes for 30 days, then it stops by itself and the token
                      is deleted. New responses reach your integrations as usual.
                    </p>
                  )}
                  <Button
                    disabled={!canEdit || pending || ticked.length === 0}
                    onClick={importForms}
                    className="justify-center"
                  >
                    {pending
                      ? "Starting…"
                      : `Import ${ticked.length} form${ticked.length === 1 ? "" : "s"}`}
                  </Button>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((step, i) => (
        <li key={step} className="flex items-start gap-2.5 text-[13px]">
          <span className="bg-foreground text-background inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
            {i + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="text-destructive flex items-start gap-1.5 text-sm">
      <X className="mt-0.5 size-3.5 shrink-0" /> {text}
    </p>
  );
}

function PlanChip({ children }: { children: string }) {
  return (
    <span className="rounded-full bg-[var(--chip-changes-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--chip-changes-fg)]">
      {children}
    </span>
  );
}
