import { FreshsalesSettings, type FieldInfo } from "../catalog";
import { noteSentFields, providerCall, registerAction } from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom } from "../mapping";
import { apiUrl, bareHost, keyCall, keyValue, refusedKey, required } from "./keyed";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * Freshsales (Freshworks CRM), P2 spec 1. A contact is upserted on its
 * email (`POST /contacts/upsert` with `unique_identifier: { emails }`),
 * so a retry, a second response or an edit updates the same contact.
 * Custom fields (`cf_…`) go under `custom_field`. Freshsales allows 1,000
 * calls an hour per account: the worker spaces sends (maxPerMinute).
 */

/** The account's address: a bundle alias on Freshworks. */
const DOMAIN = /^[a-z0-9][a-z0-9-]{0,62}\.(myfreshworks|freshworks)\.com$/;

const root = (domain: string) => `https://${domain}/crm/sales/api`;
const auth = (key: string) => ({ authorization: `Token token=${key}` });

function creds(ctx: Pick<ApiCtx, "connection">) {
  return {
    domain: keyValue(ctx.connection, "domain"),
    key: keyValue(ctx.connection, "apiKey"),
  };
}

type Field = { name: string; label: string; type: string; required?: boolean };

/** Fields Haikuform fills itself or can't write. */
const SKIP = new Set(["emails", "email", "id", "owner_id", "lead_score"]);
const UNSUPPORTED = new Set(["auto_complete", "lookup", "group_field"]);

export const freshsales: ProviderAdapter = {
  async choices() {
    return [];
  },
  async fields(ctx) {
    const { domain, key } = creds(ctx);
    const data = await keyCall<{ fields?: Field[] }>(
      ctx,
      `${root(domain)}/settings/contacts/fields`,
      { headers: auth(key) },
    );
    return (data.fields ?? [])
      .filter((f) => !SKIP.has(f.name))
      .map((f): FieldInfo => ({
        key: f.name,
        label: f.label,
        type: f.type,
        required: Boolean(f.required),
        supported: !UNSUPPORTED.has(f.type),
      }));
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["domain", "apiKey"]);
      if (!ok.ok) return ok;
      const domain = bareHost(values.domain);
      if (!DOMAIN.test(domain))
        return {
          ok: false,
          message: "Use your Freshsales address, like yourcompany.myfreshworks.com.",
        };
      return {
        ok: true,
        settings: { domain },
        secrets: { apiKey: values.apiKey.trim() },
      };
    },
    async test(ctx) {
      const { domain, key } = creds(ctx);
      try {
        await keyCall(ctx, `${root(domain)}/selector/owners`, { headers: auth(key) });
        return { ok: true, account: domain };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : refusedKey("freshsales"),
        };
      }
    },
  },
};

registerAction(
  "freshsales",
  "sync_response",
  async (job, { admin, connection, fetch }) => {
    const loaded = await loadSync(admin, job);
    if (!loaded.ok) return loaded.result;
    const { link, response, fields } = loaded.input;
    const settings = FreshsalesSettings.safeParse(link.settings);
    if (!settings.success) return mappingProblem("Choose the email answer");
    const email = emailFrom(response, settings.data.emailSource);
    if (!email) return { ok: true, skipped: "No email address in the response" };
    // The log lists the email too: it's sent, though not mapped.
    noteSentFields(job, { ...fields, email });

    const contact: Record<string, unknown> = {};
    const custom: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(fields)) {
      if (SKIP.has(name)) continue;
      const v = typeof value === "string" ? asText(value, 2000) : value;
      if (name.startsWith("cf_")) custom[name] = v;
      else contact[name] = v;
    }
    if (Object.keys(custom).length) contact.custom_field = custom;

    const { domain, key } = creds({ connection });
    const res = await providerCall(fetch, apiUrl(`${root(domain)}/contacts/upsert`), {
      method: "POST",
      headers: auth(key),
      body: JSON.stringify({ unique_identifier: { emails: email }, contact }),
    });
    if (!res.ok) return res.result;
    const id = (res.data as { contact?: { id?: unknown } }).contact?.id;
    return {
      ok: true,
      code: res.status,
      result: { contactId: id ?? null, created: res.status === 201 },
    };
  },
);
