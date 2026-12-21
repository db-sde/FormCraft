import { BrevoSettings, type FieldInfo } from "../catalog";
import {
  noteSentFields,
  providerCall,
  registerAction,
  type ActionResult,
} from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom, type MappingValue } from "../mapping";
import { apiUrl, keyCall, keyValue, refusedKey, required } from "./keyed";
import {
  consentTicked,
  FULL_NAME_FIELD,
  hasConsent,
  NO_CONSENT,
  toE164,
  withNames,
} from "./marketing";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * Brevo, P2 spec 2 (API v3, the owner's own key). A contact is created
 * or updated by email (`updateEnabled`), added to the chosen list, with
 * the mapped attributes. Double opt-in goes through Brevo's own
 * confirmation endpoint with a template tagged "optin": Brevo adds them
 * to the list once they click. A phone (the `SMS` attribute) another
 * contact already has is refused by Brevo, so the contact is sent again
 * without it and the log says so.
 */

const ROOT = "https://api.brevo.com/v3";
const auth = (ctx: Pick<ApiCtx, "connection">) => ({
  "api-key": keyValue(ctx.connection, "apiKey"),
});

/** Where people land after confirming (double opt-in). */
const confirmedUrl = () =>
  `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/subscribed`;

const SUPPORTED = new Set(["text", "date", "float", "boolean", "id"]);

export const brevo: ProviderAdapter = {
  async choices(ctx, source) {
    if (source === "lists") {
      const out: { id: string; name: string }[] = [];
      for (let offset = 0; offset < 500; offset += 50) {
        const data = await keyCall<{
          lists?: { id: number; name: string; totalSubscribers?: number }[];
          count?: number;
        }>(ctx, `${ROOT}/contacts/lists?limit=50&offset=${offset}&sort=desc`, {
          headers: auth(ctx),
        });
        for (const l of data.lists ?? [])
          out.push({
            id: String(l.id),
            name:
              typeof l.totalSubscribers === "number"
                ? `${l.name} · ${l.totalSubscribers.toLocaleString("en-US")} contacts`
                : l.name,
          });
        if ((data.lists ?? []).length < 50) break;
      }
      return out;
    }
    if (source === "templates") {
      const data = await keyCall<{
        templates?: { id: number; name: string; tag?: string; isActive?: boolean }[];
      }>(ctx, `${ROOT}/smtp/templates?templateStatus=true&limit=100&sort=desc`, {
        headers: auth(ctx),
      });
      // Brevo only accepts templates tagged "optin" for double opt-in.
      return (data.templates ?? [])
        .filter((t) => /optin/i.test(t.tag ?? ""))
        .map((t) => ({ id: String(t.id), name: `${t.name} (template ${t.id})` }));
    }
    return [];
  },
  async fields(ctx) {
    const data = await keyCall<{
      attributes?: { name: string; category: string; type?: string }[];
    }>(ctx, `${ROOT}/contacts/attributes`, { headers: auth(ctx) });
    const attrs = (data.attributes ?? []).filter((a) => a.category === "normal");
    const names = new Set(attrs.map((a) => a.name));
    const out: FieldInfo[] = attrs.map((a) => ({
      key: a.name,
      label: a.name === "SMS" ? "SMS (phone, sent as +919822012345)" : a.name,
      type: a.type ?? "text",
      required: false,
      supported: SUPPORTED.has(a.type ?? "text"),
    }));
    return names.has("FIRSTNAME") && names.has("LASTNAME")
      ? [FULL_NAME_FIELD, ...out]
      : out;
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["apiKey"]);
      if (!ok.ok) return ok;
      const key = values.apiKey.trim();
      // An SMTP key (xsmtpsib-…) can't use the contacts API.
      if (/^xsmtpsib-/.test(key))
        return {
          ok: false,
          message: "That's an SMTP key. Generate an API key (it starts with xkeysib-).",
        };
      return { ok: true, settings: {}, secrets: { apiKey: key } };
    },
    async test(ctx) {
      try {
        const me = await keyCall<{ email?: string; companyName?: string }>(
          ctx,
          `${ROOT}/account`,
          { headers: auth(ctx) },
        );
        return { ok: true, account: me.email ?? me.companyName ?? "Brevo" };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : refusedKey("brevo"),
        };
      }
    },
  },
};

/** Attributes as Brevo takes them: names split, phone in E.164. */
function attributesFrom(fields: Record<string, MappingValue>) {
  const attributes: Record<string, unknown> = {};
  let phoneDropped = false;
  for (const [key, value] of Object.entries(withNames(fields, "FIRSTNAME", "LASTNAME"))) {
    if (key === "SMS" || key === "WHATSAPP") {
      const phone = toE164(value);
      if (phone) attributes[key] = phone;
      else phoneDropped = true;
      continue;
    }
    attributes[key] = typeof value === "string" ? asText(value, 1000) : value;
  }
  return { attributes, phoneDropped };
}

/** Whether a refusal was about the list: then the list is checked. */
async function listGone(
  ctx: Pick<ApiCtx, "connection" | "fetch">,
  listId: string,
): Promise<boolean> {
  const res = await providerCall(
    ctx.fetch,
    apiUrl(`${ROOT}/contacts/lists/${encodeURIComponent(listId)}`),
    { headers: auth(ctx) },
  );
  return !res.ok && (res.result as { code?: number }).code === 404;
}

registerAction("brevo", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const parsed = BrevoSettings.safeParse(link.settings);
  if (!parsed.success) return mappingProblem("Choose a list and the email answer");
  const settings = parsed.data;
  if (!hasConsent(response, settings)) return { ok: true, skipped: NO_CONSENT };
  const email = emailFrom(response, settings.emailSource);
  if (!email) return { ok: true, skipped: "No email address in the response" };
  noteSentFields(job, { ...fields, email });
  const headers = auth({ connection });
  const ctx = { connection, fetch };

  if (!settings.updateExisting) {
    const found = await providerCall(
      fetch,
      apiUrl(`${ROOT}/contacts/${encodeURIComponent(email)}`),
      { headers },
    );
    if (found.ok) return { ok: true, skipped: "Already on the list" };
    if ((found.result as { code?: number }).code !== 404) return found.result;
  }

  let { attributes, phoneDropped } = attributesFrom(fields);
  const listId = Number(settings.listId);
  const send = () =>
    settings.doubleOptIn
      ? providerCall(fetch, apiUrl(`${ROOT}/contacts/doubleOptinConfirmation`), {
          method: "POST",
          headers,
          body: JSON.stringify({
            email,
            attributes,
            includeListIds: [listId],
            templateId: Number(settings.templateId),
            redirectionUrl: confirmedUrl(),
          }),
        })
      : providerCall(fetch, apiUrl(`${ROOT}/contacts`), {
          method: "POST",
          headers,
          body: JSON.stringify({
            email,
            attributes,
            listIds: [listId],
            updateEnabled: true,
            // Only a fresh tick re-opens emails to someone Brevo blocked.
            ...(consentTicked(response, settings) ? { emailBlacklisted: false } : {}),
          }),
        });
  if (settings.doubleOptIn && !settings.templateId)
    return mappingProblem("Choose the confirmation email for double opt-in");

  let res = await send();
  // Brevo refuses a phone another contact has: send the contact without it.
  if (
    !res.ok &&
    "SMS" in attributes &&
    /SMS|phone/i.test((res.result as { error?: string }).error ?? "")
  ) {
    const { SMS: _dropped, ...rest } = attributes;
    void _dropped;
    attributes = rest;
    phoneDropped = true;
    res = await send();
  }
  if (!res.ok) {
    const failure = res.result as Extract<ActionResult, { ok: false }>;
    if (!failure.retry && !failure.auth && (await listGone(ctx, settings.listId)))
      return { ...failure, missing: true, error: "The Brevo list was deleted" };
    return failure;
  }
  return {
    ok: true,
    code: res.status,
    result: {
      contactId: (res.data as { id?: number } | null)?.id ?? null,
      status: settings.doubleOptIn
        ? "Waiting for confirmation"
        : res.status === 201
          ? "Added"
          : "Updated",
      ...(phoneDropped ? { note: "Sent without the phone: Brevo didn't take it" } : {}),
    },
  } satisfies ActionResult;
});
