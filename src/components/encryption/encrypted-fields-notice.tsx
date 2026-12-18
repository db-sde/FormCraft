import { Lock } from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { encryptableQuestions, readEncryptionSettings } from "@/domains/encryption/rules";

/** The questions a form encrypts, by label, for a template's warning. */
export function encryptedLabels(schema: FormSchemaV1, encryption: unknown): string[] {
  const settings = readEncryptionSettings(encryption);
  if (!settings?.enabled) return [];
  const chosen = new Set(settings.questionIds);
  return encryptableQuestions(schema)
    .filter((q) => q.reason === null && (settings.scope === "whole" || chosen.has(q.id)))
    .map((q) => q.label);
}

/**
 * Encrypted forms (P3 spec 38): on a document or fillable PDF template,
 * the fields for encrypted questions are left blank (the server can't
 * read them).
 */
export function EncryptedFieldsNotice({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  return (
    <div
      className="border-warning bg-warning/10 flex items-start gap-2 rounded-md border px-3 py-2 text-sm"
      role="status"
      data-testid="encrypted-fields-notice"
    >
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        This form encrypts answers, so fields for encrypted questions are left blank in
        documents: {labels.map((l) => `“${l}”`).join(", ")}.
      </p>
    </div>
  );
}
