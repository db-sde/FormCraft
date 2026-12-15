import { CloseSettings, type FieldInfo } from "../catalog";
import { noteSentFields, providerCall, registerAction } from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom } from "../mapping";
import { apiUrl, basicAuth, keyCall, keyValue, refusedKey, required } from "./keyed";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * Close, P2 spec 1. Close has no upsert, so the lead is looked up by its
 * contact's email first: found, it's updated (its contacts are left as
 * they are); not found, a lead is created with one contact. A retry
 * after a timeout finds the lead it made. Custom fields are
 * `custom.cf_…`; the API key is the Basic user name.
 */

const ROOT = "https://api.close.com/api/v1";
const auth = (ctx: Pick<ApiCtx, "connection">) => ({
  authorization: basicAuth(keyValue(ctx.connection, "apiKey")),
});

/** The lead and contact fields offered besides custom ones. */
const BUILT_IN: FieldInfo[] = [
  {
    key: "name",
    label: "Lead name (company)",
    type: "text",
    required: false,
    supported: true,
  },
  {
    key: "description",
    label: "Lead description",
    type: "text",
    required: false,
    supported: true,
  },
  { key: "url", label: "Website", type: "text", required: false, supported: true },
  {
    key: "contact_name",
    label: "Contact name",
    type: "text",
    required: false,
    supported: true,
  },
  {
    key: "contact_title",
    label: "Contact title",
    type: "text",
    required: false,
    supported: true,
  },
  {
    key: "contact_phone",
    label: "Contact phone",
    type: "text",
    required: false,
    supported: true,
  },
];
const CONTACT = new Set(["contact_name", "contact_title", "contact_phone"]);
const LEAD = new Set(["name", "description", "url"]);

export const close: ProviderAdapter = {
  async choices() {
    return [];
  },
  async fields(ctx) {
    const data = await keyCall<{ data?: { id: string; name: string; type: string }[] }>(
      ctx,
      `${ROOT}/custom_field/lead/`,
      { headers: auth(ctx) },
    );
    const custom = (data.data ?? []).map((f): FieldInfo => ({
      key: `custom.${f.id}`,
      label: f.name,
      type: f.type,
      required: false,
      supported: !["user", "contact", "hidden"].includes(f.type),
    }));
    return [...BUILT_IN, ...custom];
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["apiKey"]);
      if (!ok.ok) return ok;
      return { ok: true, settings: {}, secrets: { apiKey: values.apiKey.trim() } };
    },
    async test(ctx) {
      try {
        const me = await keyCall<{ email?: string; first_name?: string }>(
          ctx,
          `${ROOT}/me/`,
          { headers: auth(ctx) },
        );
        return { ok: true, account: me.email ?? me.first_name ?? "Close" };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : refusedKey("close"),
        };
      }
    },
  },
};

registerAction("close", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const settings = CloseSettings.safeParse(link.settings);
  if (!settings.success) return mappingProblem("Choose the email answer");
  const email = emailFrom(response, settings.data.emailSource);
  if (!email) return { ok: true, skipped: "No email address in the response" };
  // The log lists the email too: it's sent, though not mapped.
  noteSentFields(job, { ...fields, email });

  const lead: Record<string, unknown> = {};
  const contact: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    const v = typeof value === "string" ? asText(value, 2000) : value;
    if (LEAD.has(key) || key.startsWith("custom.")) lead[key] = v;
    else if (CONTACT.has(key)) contact[key.slice("contact_".length)] = v;
  }
  const headers = auth({ connection });

  // Email addresses can't hold a double quote, so the query is safe.
  const found = await providerCall(
    fetch,
    apiUrl(
      `${ROOT}/lead/?query=${encodeURIComponent(`email_address:"${email}"`)}&_limit=1&_fields=id`,
    ),
    { headers },
  );
  if (!found.ok) return found.result;
  const existing = (found.data as { data?: { id?: string }[] }).data?.[0]?.id;

  const res = existing
    ? await providerCall(fetch, apiUrl(`${ROOT}/lead/${encodeURIComponent(existing)}/`), {
        method: "PUT",
        headers,
        body: JSON.stringify(lead),
      })
    : await providerCall(fetch, apiUrl(`${ROOT}/lead/`), {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...lead,
          name: lead.name ?? contact.name ?? email,
          contacts: [
            {
              name: contact.name ?? email,
              ...(contact.title ? { title: contact.title } : {}),
              emails: [{ email, type: "office" }],
              ...(contact.phone
                ? { phones: [{ phone: contact.phone, type: "office" }] }
                : {}),
            },
          ],
        }),
      });
  if (!res.ok) return res.result;
  const id = (res.data as { id?: string }).id ?? existing ?? null;
  return { ok: true, code: res.status, result: { leadId: id, created: !existing } };
});
