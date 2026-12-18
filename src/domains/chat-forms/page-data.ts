import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { aiConfigured } from "@/domains/ai/config";
import type { Entitlements } from "@/domains/billing/entitlements";
import { compileFormSchema, type CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { creditsInfo } from "@/domains/translation/jobs";
import { answerableCount, chatUnavailableReason, readChatAgent } from "./settings";

/** What Settings → Form style shows (P3 spec 51). */
export async function chatSettingsData(
  admin: SupabaseClient<Database>,
  input: {
    formId: string;
    workspaceId: string;
    entitlements: Entitlements;
    draft: FormSchemaV1 | null;
  },
) {
  const [{ data: form }, { data: encrypted }, credits] = await Promise.all([
    admin.from("forms").select("chat_agent").eq("id", input.formId).maybeSingle(),
    admin.rpc("chat_form_encrypted", { p_form_id: input.formId }),
    creditsInfo(admin, input.workspaceId, input.entitlements).catch(() => ({
      left: null,
    })),
  ]);
  let compiled: CompiledFormV1 | null = null;
  try {
    compiled = input.draft ? compileFormSchema(input.draft) : null;
  } catch {
    // A draft that can't compile yet: no preview until it's fixed.
  }
  // The plan is shown separately (as an upgrade note); these can't be
  // fixed by upgrading.
  const reason = chatUnavailableReason({
    allowed: true,
    encrypted: encrypted === true,
    aiConfigured: aiConfigured(),
  });
  return {
    initial: readChatAgent(form?.chat_agent),
    unavailable: reason,
    questions: input.draft ? answerableCount(input.draft) : 0,
    creditsLeft: credits.left,
    compiled,
  };
}
