"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import {
  connectorChoicesAction,
  connectorFieldsAction,
  deleteConnectorLinkAction,
  saveConnectorLinkAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/connector-actions";
import {
  fieldMatches,
  type AppInfo,
  type Choice,
  type FieldInfo,
  type SettingSpec,
} from "@/domains/connectors/catalog";
import type { MappingRow } from "@/domains/connectors/mapping";
import {
  consentQuestionId,
  emailSources,
  NO_EMAIL_QUESTION,
} from "@/domains/connectors/marketing-rules";
import type { Condition } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";

export type AppLinkState = {
  enabled: boolean;
  settings: Record<string, unknown>;
  mapping: MappingRow[];
  condition: Condition | null;
  /** Also sends respondents' edits (P2 spec 1, spec 6). */
  sendEdits: boolean;
};

export type AppState = {
  provider: AppInfo["provider"];
  /** The plan doesn't include this app: why, shown instead of Connect. */
  lockedReason?: string | null;
  connection: { label: string | null; status: "ok" | "invalid" } | null;
  link: AppLinkState | null;
};

type Option = { value: string; label: string };
type QuestionOption = { id: string; label: string; type: string };

const NONE = "__none";
const FIXED = "__fixed";

function defaults(app: AppInfo, schema: FormSchemaV1 | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of app.settings) {
    if (s.kind === "static") out[s.key] = s.options[0]?.id;
    if (s.kind === "switch") out[s.key] = s.default ?? false;
    if (s.kind === "tags") out[s.key] = [];
    if (s.kind === "text" && s.default) out[s.key] = s.default;
    // The form's consent box (spec 5) and first email question (spec 2).
    if (s.kind === "question" && s.prefer === "consent") {
      const id = consentQuestionId(schema);
      if (id) out[s.key] = id;
    }
    if (s.kind === "source" && s.key === "emailSource" && app.marketing) {
      const first = emailSources(schema)[0];
      if (first) out[s.key] = first;
    }
  }
  return out;
}

function Picker({
  label,
  value,
  options,
  onChange,
  optional,
  placeholder = "Choose…",
}: {
  label: string;
  value: string | undefined;
  options: Choice[];
  onChange: (value: string | undefined) => void;
  optional?: boolean;
  placeholder?: string;
}) {
  return (
    <Select
      value={value ?? (optional ? NONE : "")}
      onValueChange={(v) => onChange(v === NONE ? undefined : v)}
    >
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {optional && <SelectItem value={NONE}>None</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Options loaded from the app (bases, tables…), reloaded when the
 * setting they depend on changes. */
function RemoteChoice({
  formId,
  provider,
  spec,
  parent,
  value,
  onChange,
}: {
  formId: string;
  provider: string;
  spec: Extract<SettingSpec, { kind: "choice" }>;
  parent: string | undefined;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  // Results are kept with the parent they were loaded for, so a new
  // parent shows "Loading…" rather than the old list.
  const [loaded, setLoaded] = useState<{
    key: string;
    result: Awaited<ReturnType<typeof connectorChoicesAction>>;
  } | null>(null);
  const waiting = Boolean(spec.parent && !parent);
  const key = `${spec.source}|${parent ?? ""}`;
  useEffect(() => {
    if (waiting) return;
    let live = true;
    connectorChoicesAction(formId, provider, spec.source, parent).then((result) => {
      if (live) setLoaded({ key, result });
    });
    return () => {
      live = false;
    };
  }, [formId, provider, spec.source, parent, waiting, key]);
  const state =
    loaded?.key !== key
      ? ({ status: "loading" } as const)
      : loaded.result.ok
        ? ({ status: "ready", choices: loaded.result.choices } as const)
        : ({ status: "error", message: loaded.result.message } as const);
  if (waiting)
    return <p className="text-muted-foreground text-sm">Choose the one above first.</p>;
  if (state.status === "loading")
    return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (state.status === "error")
    return <p className="text-destructive text-sm">{state.message}</p>;
  if (!state.choices.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing found. Check it&apos;s shared with Haikuform in the app.
      </p>
    );
  }
  return (
    <Picker
      label={spec.label}
      value={value}
      options={state.choices}
      onChange={onChange}
      optional={spec.optional}
    />
  );
}

function MappingEditor({
  fields,
  sources,
  rows,
  onChange,
  reserved,
  free = false,
}: {
  fields: FieldInfo[];
  sources: Option[];
  rows: MappingRow[];
  onChange: (rows: MappingRow[]) => void;
  /** Fields filled automatically (the response ID field). */
  reserved: string[];
  /** Names are typed (analytics properties), not picked. */
  free?: boolean;
}) {
  const writable = fields.filter((f) => f.supported && !reserved.includes(f.key));
  const used = new Set(rows.map((r) => r.field));
  const next = free
    ? rows.length < 50
      ? { key: `property_${rows.length + 1}` }
      : undefined
    : writable.find((f) => !used.has(f.key));
  const set = (i: number, patch: Partial<MappingRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => {
        const fixed = row.source.startsWith("text:");
        return (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            {free ? (
              <Input
                aria-label={`Property name ${i + 1}`}
                maxLength={60}
                value={row.field}
                onChange={(e) => set(i, { field: e.target.value })}
              />
            ) : (
              <Picker
                label={`Field ${i + 1}`}
                value={row.field}
                options={writable
                  .filter((f) => f.key === row.field || !used.has(f.key))
                  .map((f) => ({
                    id: f.key,
                    name: `${f.label}${f.required ? " *" : ""}`,
                  }))}
                onChange={(field) => field && set(i, { field })}
              />
            )}
            <div className="flex flex-col gap-1.5">
              <Select
                value={fixed ? FIXED : row.source}
                onValueChange={(v) => set(i, { source: v === FIXED ? "text:" : v })}
              >
                <SelectTrigger className="w-full" aria-label={`Value for field ${i + 1}`}>
                  <SelectValue placeholder="From…" />
                </SelectTrigger>
                <SelectContent>
                  {sources.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                  <SelectItem value={FIXED}>Fixed text…</SelectItem>
                </SelectContent>
              </Select>
              {fixed && (
                <Input
                  aria-label={`Fixed text for field ${i + 1}`}
                  maxLength={300}
                  value={row.source.slice(5)}
                  onChange={(e) => set(i, { source: `text:${e.target.value}` })}
                />
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove field ${i + 1}`}
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              <X />
            </Button>
          </div>
        );
      })}
      {next && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() =>
            onChange([
              ...rows,
              { field: next.key, source: sources[0]?.value ?? "meta:response_id" },
            ])
          }
        >
          <Plus /> {free ? "Add a property" : "Add a field"}
        </Button>
      )}
    </div>
  );
}

export function LinkEditor({
  formId,
  app,
  initial,
  schema,
  sources,
  questions,
  onDone,
}: {
  formId: string;
  app: AppInfo;
  initial: AppLinkState | null;
  schema: FormSchemaV1 | null;
  sources: Option[];
  questions: QuestionOption[];
  onDone: (saved: AppLinkState | null | "removed") => void;
}) {
  const [settings, setSettings] = useState<Record<string, unknown>>(
    initial?.settings ?? defaults(app, schema),
  );
  const [mapping, setMapping] = useState<MappingRow[]>(initial?.mapping ?? []);
  const [condition, setCondition] = useState<Condition | undefined>(
    initial?.condition ?? undefined,
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [sendEdits, setSendEdits] = useState(initial?.sendEdits ?? false);
  const [loadedFields, setLoadedFields] = useState<{
    key: string;
    result: Awaited<ReturnType<typeof connectorFieldsAction>>;
  } | null>(null);
  const [pending, start] = useTransition();
  const str = (key: string) =>
    typeof settings[key] === "string" ? (settings[key] as string) : undefined;
  const set = (key: string, value: unknown) =>
    setSettings((s) => {
      const out = { ...s, [key]: value };
      // A new base or database: what depended on the old one goes.
      for (const spec of app.settings) {
        if (spec.kind === "choice" && spec.parent === key) delete out[spec.key];
      }
      return out;
    });

  const needKey = app.fieldsNeed.map((k) => str(k) ?? "").join("|");
  const ready = app.fieldsNeed.every((k) => str(k));
  useEffect(() => {
    if (!ready) return;
    let live = true;
    connectorFieldsAction(
      formId,
      app.provider,
      Object.fromEntries(app.fieldsNeed.map((k) => [k, settings[k]])),
    ).then((result) => {
      if (live) setLoadedFields({ key: needKey, result });
    });
    return () => {
      live = false;
    };
    // Only the settings the field list depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, app.provider, needKey, ready]);
  const fields = !ready
    ? ({ status: "idle" } as const)
    : loadedFields?.key !== needKey
      ? ({ status: "loading" } as const)
      : loadedFields.result.ok
        ? ({ status: "ready", fields: loadedFields.result.fields } as const)
        : ({ status: "error", message: loadedFields.result.message } as const);

  const fieldList = fields.status === "ready" ? fields.fields : [];
  const reserved = app.settings
    .filter((s) => s.kind === "field" && s.key !== "externalIdField")
    .map((s) => str(s.key))
    .filter((v): v is string => Boolean(v));
  const mapped = new Set(mapping.map((r) => r.field));
  const missing = fieldList.filter(
    (f) => f.required && f.supported && !mapped.has(f.key) && !reserved.includes(f.key),
  );
  const unsupported = fieldList.filter((f) => !f.supported);
  const id = `app-${app.provider}`;
  // Google Drive copies files: nothing to map (F-50).
  const hasMapping = app.provider !== "google_drive";
  // Email apps (spec 2) need an email question, and only offer those.
  const emails = app.marketing ? emailSources(schema) : [];
  const noEmail = Boolean(app.marketing && schema && !emails.length);
  const visible = app.settings.filter(
    (spec) =>
      (!spec.when || settings[spec.when] === true) &&
      (!spec.outcomeQuiz || !!schema?.outcomes?.on),
  );

  return (
    <form
      className="bg-background flex flex-col gap-3.5 rounded-sm p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const link = {
            enabled,
            settings,
            mapping,
            condition: condition ?? null,
            sendEdits: Boolean(app.updates && sendEdits),
          };
          const result = await saveConnectorLinkAction(formId, app.provider, link);
          if (result.ok) {
            toast.success("Saved.");
            onDone(link);
          } else toast.error(result.message);
        });
      }}
    >
      {noEmail && (
        <p role="alert" className="text-sm text-[var(--alert-warning-fg)]">
          {NO_EMAIL_QUESTION(app.label)}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((spec) => (
          <div key={spec.key} className="flex flex-col gap-1.5">
            {spec.kind === "switch" ? (
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={settings[spec.key] === true}
                  onCheckedChange={(v) => set(spec.key, v)}
                  aria-label={spec.label}
                />
                <span className="font-semibold">{spec.label}</span>
              </label>
            ) : (
              <Label htmlFor={`${id}-${spec.key}`}>{spec.label}</Label>
            )}
            {spec.kind === "choice" && (
              <RemoteChoice
                formId={formId}
                provider={app.provider}
                spec={spec}
                parent={spec.parent ? str(spec.parent) : undefined}
                value={str(spec.key)}
                onChange={(v) => set(spec.key, v)}
              />
            )}
            {spec.kind === "static" && (
              <Picker
                label={spec.label}
                value={str(spec.key)}
                options={spec.options}
                onChange={(v) => set(spec.key, v)}
              />
            )}
            {spec.kind === "field" &&
              (fields.status === "ready" ? (
                <Picker
                  label={spec.label}
                  optional={spec.optional}
                  value={str(spec.key)}
                  options={fieldList
                    .filter((f) => fieldMatches(f, spec.types))
                    .map((f) => ({ id: f.key, name: f.label }))}
                  onChange={(v) => set(spec.key, v)}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  {fields.status === "loading"
                    ? "Loading…"
                    : "Choose the destination first."}
                </p>
              ))}
            {spec.kind === "question" && (
              <Picker
                label={spec.label}
                optional={spec.optional}
                value={str(spec.key)}
                options={questions
                  .filter((q) => spec.types.includes(q.type))
                  .map((q) => ({ id: q.id, name: q.label }))}
                onChange={(v) => set(spec.key, v)}
              />
            )}
            {spec.kind === "source" && (
              <Picker
                label={spec.label}
                value={str(spec.key)}
                options={sources
                  .filter(
                    (s) =>
                      !(app.marketing && spec.key === "emailSource") ||
                      emails.includes(s.value),
                  )
                  .map((s) => ({ id: s.value, name: s.label }))}
                onChange={(v) => set(spec.key, v)}
              />
            )}
            {spec.kind === "text" && (
              <Input
                id={`${id}-${spec.key}`}
                maxLength={spec.max}
                placeholder={spec.placeholder}
                value={str(spec.key) ?? ""}
                onChange={(e) => set(spec.key, e.target.value)}
              />
            )}
            {spec.kind === "tags" && (
              <Input
                id={`${id}-${spec.key}`}
                placeholder="newsletter, webinar"
                defaultValue={((settings[spec.key] as string[] | undefined) ?? []).join(
                  ", ",
                )}
                onChange={(e) =>
                  set(
                    spec.key,
                    e.target.value
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .slice(0, 10),
                  )
                }
              />
            )}
            {spec.help && (
              <span className="text-muted-foreground text-xs">{spec.help}</span>
            )}
          </div>
        ))}
      </div>

      {app.marketing && !str("consentQuestionId") && (
        <div className="flex flex-col gap-2 rounded-sm border border-[var(--alert-warning-border,var(--border))] bg-[var(--alert-warning-bg)] p-3 text-sm">
          <p className="text-[var(--alert-warning-fg)]">
            People who fill this form haven&apos;t agreed to marketing emails. Add a
            consent checkbox, or only use this {app.destination ?? "list"} for replies to
            their enquiry.
          </p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={settings.lawfulBasis === true}
              onChange={(e) => set("lawfulBasis", e.target.checked)}
            />
            <span>I have another lawful reason to email these people</span>
          </label>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {/* Apps with nothing to map (Google Drive copies files, F-50). */}
        <span className="text-sm font-semibold" hidden={!hasMapping}>
          {app.freeFields ? "Event properties" : "Fields"}
        </span>
        {app.freeFields && (
          <span className="text-muted-foreground text-xs">
            Each property is sent with the event. The response ID, form ID and form title
            are always sent.
          </span>
        )}
        {fields.status === "error" && (
          <p className="text-destructive text-sm">{fields.message}</p>
        )}
        {fields.status === "loading" && (
          <p className="text-muted-foreground text-sm">Loading fields…</p>
        )}
        {fields.status === "ready" && hasMapping && (
          <MappingEditor
            fields={fieldList}
            sources={sources}
            rows={mapping}
            onChange={setMapping}
            reserved={reserved}
            free={app.freeFields}
          />
        )}
        {missing.length > 0 && (
          <p role="status" className="text-sm text-[var(--alert-warning-fg)]">
            Required in {app.label}: {missing.map((f) => f.label).join(", ")}.
          </p>
        )}
        {unsupported.length > 0 && (
          <p className="text-muted-foreground text-xs">
            Can&apos;t be filled from a form:{" "}
            {unsupported.map((f) => `${f.label} (${f.type})`).join(", ")}.
          </p>
        )}
        <span className="text-muted-foreground text-xs">{app.dedupe}</span>
      </div>

      {schema && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Only when</span>
          <ConditionEditor
            schema={schema}
            value={condition}
            onChange={setCondition}
            label="Only when"
          />
          {!condition && (
            <span className="text-muted-foreground text-xs">
              No conditions: every completed response.
            </span>
          )}
        </div>
      )}

      {app.updates && (
        <label className="flex items-start gap-2 text-sm">
          <Switch
            checked={sendEdits}
            onCheckedChange={setSendEdits}
            aria-label="Also send edited responses"
          />
          <span className="flex flex-col">
            <span className="font-semibold">Also send edited responses</span>
            <span className="text-muted-foreground text-xs">
              When a respondent changes their answers, {app.label} gets the new ones (
              {app.freeFields ? 'as an "(edited)" event' : "the same record is updated"}).
            </span>
          </span>
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-label={`Send responses to ${app.label}`}
        />
        On
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending || noEmail}>
          {pending && <ButtonSpinner />}
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        {initial && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive ml-auto"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await deleteConnectorLinkAction(formId, app.provider);
                if (r.ok) onDone("removed");
                else toast.error(r.message);
              })
            }
          >
            Stop sending to {app.label}
          </Button>
        )}
      </div>
    </form>
  );
}
