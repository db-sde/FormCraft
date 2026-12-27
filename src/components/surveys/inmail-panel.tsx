"use client";

import { useState } from "react";
import { Copy, Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";
import {
  copiedHref,
  copyHtml,
  EMAIL_TOOLS,
  INMAIL_STYLE,
  inmailHtml,
  mergeTag,
  type EmailTool,
  type InmailQuestion,
  type InmailSettings,
} from "@/domains/surveys/inmail";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { fillTemplate, type ContactValues } from "@/domains/surveys/model";

const select = "border-border bg-background h-9 rounded-md border px-2 text-sm";

export type FirstQuestion = InmailQuestion | { reason: string };

function kindLabel(q: InmailQuestion) {
  if (q.type === "yes_no") return "Yes or no";
  if (q.type === "rating") return `Star rating, ${q.choices.length} stars`;
  return `Opinion scale ${q.choices[0]!.label} to ${q.choices.at(-1)!.label}`;
}

/**
 * "Put the first question in the email" (P3 spec 41, screen inmail-01):
 * the toggle and its text, and Copy HTML for the owner's own email tool.
 */
export function InmailSection({
  question,
  settings,
  onChange,
  formUrl,
  hasEmailField,
}: {
  question: FirstQuestion;
  settings: InmailSettings;
  onChange: (next: InmailSettings) => void;
  formUrl: string;
  hasEmailField: boolean;
}) {
  const [tool, setTool] = useState<EmailTool>("mailchimp");
  const [custom, setCustom] = useState("");
  const [passEmail, setPassEmail] = useState(true);
  const ok = !("reason" in question);
  const set = <K extends keyof InmailSettings>(key: K, value: InmailSettings[K]) =>
    onChange({ ...settings, [key]: value });
  const tag = passEmail ? mergeTag(tool, custom) || null : null;

  return (
    <section
      className="border-border flex flex-col gap-3 rounded-md border p-4"
      data-testid="inmail-section"
    >
      <label className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-base font-semibold">
            Put the first question in the email
          </span>
          {ok ? (
            <span className="text-muted-foreground block text-xs">
              1 · {readableTitle(question.label, [], "")} · {kindLabel(question)}
            </span>
          ) : (
            <span
              className="text-muted-foreground block text-xs"
              data-testid="inmail-reason"
            >
              {question.reason}
            </span>
          )}
        </span>
        <Switch
          aria-label="Put the first question in the email"
          checked={ok && settings.on}
          disabled={!ok}
          onCheckedChange={(on) => set("on", on)}
        />
      </label>

      {ok && settings.on && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            Text above the question
            <Input
              value={settings.above}
              maxLength={200}
              onChange={(e) => set("above", e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Text under the question
            <Input
              value={settings.below}
              maxLength={200}
              onChange={(e) => set("below", e.target.value)}
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            Show the question&apos;s description
            <Switch
              checked={settings.showDescription}
              onCheckedChange={(v) => set("showDescription", v)}
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Count answers given only in the email
              <span className="text-muted-foreground block text-xs">
                A tapped answer is kept as a partial response even if they close the form.
              </span>
            </span>
            <Switch
              checked={settings.countEmailOnly}
              onCheckedChange={(v) => set("countEmailOnly", v)}
            />
          </label>
        </>
      )}

      {ok && (
        <div className="border-border flex flex-col gap-2 rounded-md border border-dashed p-3">
          <p className="text-sm font-semibold">Copy HTML for your own email tool</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2">
              Email tool
              <select
                className={select}
                value={tool}
                onChange={(e) => setTool(e.target.value as EmailTool)}
              >
                {EMAIL_TOOLS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {tool === "other" && (
              <Input
                aria-label="Merge tag for the email"
                placeholder="{{email}}"
                className="w-40"
                maxLength={60}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            )}
            <label className="flex items-center gap-2">
              <Switch checked={passEmail} onCheckedChange={setPassEmail} />
              Pass the person&apos;s email
            </label>
          </div>
          {passEmail && tag && (
            <p className="text-muted-foreground text-xs">
              Adds {tag}
              {hasEmailField
                ? "."
                : ". Add a hidden field named email to the form to keep it."}
            </p>
          )}
          <code
            className="bg-muted block overflow-x-auto rounded px-2 py-1 text-xs whitespace-nowrap"
            data-testid="inmail-sample-link"
          >
            {`<a href="${copiedHref(formUrl, question.choices.length - 1, tag)}">${question.choices.at(-1)!.label}</a>`}
          </code>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                const html = copyHtml({ question, settings, formUrl, tag });
                try {
                  await navigator.clipboard.writeText(html);
                  toast.success("HTML copied.");
                } catch {
                  toast.error("Couldn't copy. Your browser blocked it.");
                }
              }}
            >
              <Copy /> Copy HTML
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            Answers from copied HTML come in as normal responses. Use a send from
            Haikuform to track who answered.
          </p>
        </div>
      )}
    </section>
  );
}

/** The email as it will look, at a desktop or phone width. The same
 * block the send builds; the links here go nowhere. */
export function InmailPreview({
  question,
  settings,
  contact,
  postalAddress,
}: {
  question: InmailQuestion;
  settings: InmailSettings;
  contact: ContactValues;
  postalAddress: string;
}) {
  const [phone, setPhone] = useState(false);
  const block = inmailHtml({
    question,
    settings,
    fill: (text) => fillTemplate(text, contact),
    hrefFor: () => "#",
    openHref: "#",
  });
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const doc = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${INMAIL_STYLE}body{margin:0}</style></head><body style="background:#f6f4f1;padding:16px 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17181c"><div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e6e3dd;border-radius:14px;padding:22px">${block}</div><p style="text-align:center;font-size:12px;color:#8a8883">${postalAddress ? `${esc(postalAddress)} · ` : ""}<u>Unsubscribe</u></p></body></html>`;
  return (
    <div className="flex flex-col gap-2" data-testid="inmail-preview">
      <div className="flex gap-1">
        <Button
          type="button"
          size="sm"
          variant={phone ? "ghost" : "outline"}
          aria-pressed={!phone}
          onClick={() => setPhone(false)}
        >
          <Monitor /> Desktop
        </Button>
        <Button
          type="button"
          size="sm"
          variant={phone ? "outline" : "ghost"}
          aria-pressed={phone}
          onClick={() => setPhone(true)}
        >
          <Smartphone /> Phone
        </Button>
      </div>
      <iframe
        title="Email preview"
        sandbox=""
        srcDoc={doc}
        className="border-border mx-auto h-[360px] rounded-md border bg-white"
        style={{ width: phone ? 360 : "100%" }}
      />
    </div>
  );
}
