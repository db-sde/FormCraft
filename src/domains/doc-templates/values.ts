import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import type { ResponseContext } from "@/domains/responses/context";
import { formatAnswerValue } from "@/domains/responses/format";
import { isEncryptedMarker } from "@/domains/encryption/marker";
import { currencyDigits } from "@/domains/forms/products";
import { sniffContentType } from "@/domains/uploads/sniff";
import { answerQuestions, tagKeys, type SavedKeys } from "./keys";
import { formatDate, type Scope, type TagValue } from "./language";

type Client = SupabaseClient<Database>;

/**
 * What every tag means for one response (P3 spec 29). Answers come from
 * the response's own form version; a question not answered (or skipped
 * by logic) prints nothing. Pictures (signatures, image uploads) are
 * read from storage here and passed in as data: URLs, so the renderer
 * itself never reaches the network.
 */

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
/** Pictures larger than this are left out (they'd bloat every copy). */
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** A calendar day in a time zone, as YYYY-MM-DD. */
export function dayIn(iso: string, timeZone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function itemsOf(
  question: QuestionV1,
  value: unknown,
  text: string,
): string[] | undefined {
  if (question.type === "multi_select" || question.type === "ranking") {
    if (!Array.isArray(value)) return undefined;
    return value.map((v) => {
      if (typeof v === "string" && v.startsWith("other:")) return v.slice(6);
      return question.settings.options.find((o) => o.id === v)?.label ?? String(v);
    });
  }
  if (question.type === "repeat_group" || question.type === "matrix") {
    return text ? text.split(question.type === "matrix" ? "; " : "\n") : [];
  }
  return undefined;
}

function truthyOf(question: QuestionV1, value: unknown, text: string): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (question.type === "yes_no") return value === true;
  if (Array.isArray(value)) return value.length > 0;
  return text.trim() !== "";
}

function amountOf(question: QuestionV1, value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && question.type === "number" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function dateOf(question: QuestionV1, value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (question.type === "date" || question.type === "datetime") return value;
  return undefined;
}

async function imageOf(
  admin: Client,
  storagePath: string,
  alt: string,
): Promise<{ src: string; alt: string } | null> {
  const { data } = await admin.storage.from("response-uploads").download(storagePath);
  if (!data || data.size > IMAGE_MAX_BYTES) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  const type = sniffContentType(bytes)?.mimeType;
  if (!type || !IMAGE_TYPES.has(type)) return null;
  return { src: `data:${type};base64,${Buffer.from(bytes).toString("base64")}`, alt };
}

function plain(text: string, extra: Partial<TagValue> = {}): TagValue {
  return { text, truthy: text.trim() !== "", ...extra };
}

/** The scope for a response's documents. */
export async function buildScope(
  admin: Client,
  ctx: ResponseContext,
  options: {
    savedKeys: SavedKeys;
    number: number | null;
    workspaceName: string;
    calculations: Record<string, unknown>;
    /** Word files can't take pictures from answers in this build. */
    images: boolean;
  },
): Promise<Scope> {
  const scope: Scope = {};
  const keys = tagKeys(ctx.schema, options.savedKeys);
  const shown = new Set(ctx.path.map((q) => q.id));
  const uploadNames = new Map([...ctx.uploads].map(([id, u]) => [id, u.name]));

  for (const question of answerQuestions(ctx.schema)) {
    const key = keys.get(question.id);
    if (!key) continue;
    // Skipped by logic: as if unanswered. Encrypted (P3 spec 38): left
    // blank, the server can't read it.
    const raw = shown.has(question.id) ? ctx.answers[question.id] : undefined;
    const value = isEncryptedMarker(raw) ? undefined : raw;
    const text =
      value === undefined ? "" : formatAnswerValue(question, value, { uploadNames });
    const tag: TagValue = {
      text,
      truthy: truthyOf(question, value, text),
      items: itemsOf(question, value, text),
      amount: amountOf(question, value),
      date: dateOf(question, value),
    };
    if (question.type === "products" && ctx.order) {
      tag.amount = ctx.order.total / 10 ** currencyDigits(ctx.order.currency);
    }
    if (
      options.images &&
      (question.type === "signature" || question.type === "file_upload") &&
      typeof value === "string"
    ) {
      const upload = ctx.uploads.get(value);
      if (upload) {
        const image = await imageOf(
          admin,
          upload.storagePath,
          question.type === "signature" ? "Signature" : upload.name,
        ).catch(() => null);
        if (image) tag.images = [image];
      }
    }
    scope[`answer.${key}`] = tag;
  }

  const zone = ctx.schema.meta.timezone;
  const completed = ctx.completedAt ?? new Date().toISOString();
  const day = dayIn(completed, zone);
  scope["response.number"] = plain(options.number ? String(options.number) : "", {
    amount: options.number ?? undefined,
  });
  scope["response.date"] = plain(formatDate(day), { date: day });
  scope["form.title"] = plain(ctx.form.title);
  scope["workspace.name"] = plain(options.workspaceName);

  for (const field of ctx.schema.hiddenFields ?? []) {
    scope[`hidden.${field.name}`] = plain(ctx.hidden[field.name] ?? "");
  }
  for (const variable of ctx.schema.variables ?? []) {
    const v = ctx.variables[variable.id];
    if (v === undefined || v === null) {
      scope[`calc.${variable.name}`] = plain("");
      continue;
    }
    const text = Array.isArray(v) ? v.join(", ") : String(v);
    scope[`calc.${variable.name}`] = plain(text, {
      amount: typeof v === "number" ? v : undefined,
      truthy: typeof v === "boolean" ? v : text !== "" && text !== "0",
    });
  }
  for (const calc of ctx.schema.calculations ?? []) {
    const v = options.calculations[calc.name];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      scope[`calc.${calc.name}`] ??= plain("");
      continue;
    }
    const decimals = calc.format.decimals;
    const text =
      calc.format.kind === "currency" && calc.format.currency
        ? new Intl.NumberFormat(calc.format.currency === "INR" ? "en-IN" : "en-US", {
            style: "currency",
            currency: calc.format.currency,
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }).format(v)
        : calc.format.kind === "percent"
          ? `${v.toFixed(decimals)}%`
          : v.toFixed(decimals);
    scope[`calc.${calc.name}`] = plain(text, { amount: v, truthy: v !== 0 });
  }
  return scope;
}

export { sampleScope } from "./sample";
