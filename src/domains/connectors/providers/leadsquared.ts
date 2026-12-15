import { LeadSquaredSettings, type FieldInfo } from "../catalog";
import { noteSentFields, providerCall, registerAction } from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom } from "../mapping";
import { apiUrl, bareHost, keyCall, keyValue, refusedKey, required } from "./keyed";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * LeadSquared, P2 spec 1. Lead.Capture creates the lead or updates the
 * one with the same email (`SearchBy: EmailAddress`), so retries and
 * edits update it. Keys go in the x-LSQ headers, never in the URL.
 * LeadSquared keeps a lead's first source: a mapped Source only applies
 * to new leads (its rule, said in the panel).
 */

/** The account's API host: one per data centre. */
const HOST = /^api(-[a-z0-9]{2,12})?\.leadsquared\.com$/;

function creds(ctx: Pick<ApiCtx, "connection">) {
  const c = ctx.connection;
  return {
    root: `https://${keyValue(c, "host")}/v2/LeadManagement.svc`,
    headers: {
      "x-LSQ-AccessKey": keyValue(c, "accessKey"),
      "x-LSQ-SecretKey": keyValue(c, "secretKey"),
    },
  };
}

type Meta = {
  SchemaName: string;
  DisplayName: string;
  DataType: string;
  IsMandatory?: boolean;
};

const SKIP = new Set(["EmailAddress", "ProspectID", "ProspectId", "SearchBy"]);
const UNSUPPORTED = new Set(["ActiveUsers", "Lead", "CustomObject", "Product"]);

export const leadsquared: ProviderAdapter = {
  async choices() {
    return [];
  },
  async fields(ctx) {
    const { root, headers } = creds(ctx);
    const data = await keyCall<Meta[]>(ctx, `${root}/LeadsMetaData.Get`, { headers });
    return (Array.isArray(data) ? data : [])
      .filter((f) => f.SchemaName && !SKIP.has(f.SchemaName))
      .map((f): FieldInfo => ({
        key: f.SchemaName,
        label: f.DisplayName || f.SchemaName,
        type: f.DataType,
        required: Boolean(f.IsMandatory),
        supported: !UNSUPPORTED.has(f.DataType),
      }));
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["host", "accessKey", "secretKey"]);
      if (!ok.ok) return ok;
      const host = bareHost(values.host);
      if (!HOST.test(host))
        return {
          ok: false,
          message: "Use the API host LeadSquared shows, like api-in21.leadsquared.com.",
        };
      return {
        ok: true,
        settings: { host },
        secrets: {
          accessKey: values.accessKey.trim(),
          secretKey: values.secretKey.trim(),
        },
      };
    },
    async test(ctx) {
      const { root, headers } = creds(ctx);
      try {
        await keyCall(
          ctx,
          `${root}/LeadsMetaData.Get`,
          { headers },
          "access and secret keys",
        );
        return { ok: true, account: keyValue(ctx.connection, "host") };
      } catch (error) {
        return {
          ok: false,
          reason:
            error instanceof Error
              ? error.message
              : refusedKey("leadsquared", "access and secret keys"),
        };
      }
    },
  },
};

registerAction(
  "leadsquared",
  "sync_response",
  async (job, { admin, connection, fetch }) => {
    const loaded = await loadSync(admin, job);
    if (!loaded.ok) return loaded.result;
    const { link, response, fields } = loaded.input;
    const settings = LeadSquaredSettings.safeParse(link.settings);
    if (!settings.success) return mappingProblem("Choose the email answer");
    const email = emailFrom(response, settings.data.emailSource);
    if (!email) return { ok: true, skipped: "No email address in the response" };
    // The log lists the email too: it's sent, though not mapped.
    noteSentFields(job, { ...fields, email });

    const attributes = [{ Attribute: "EmailAddress", Value: email }];
    for (const [name, value] of Object.entries(fields)) {
      if (SKIP.has(name) || value === null) continue;
      attributes.push({
        Attribute: name,
        Value: typeof value === "string" ? (asText(value, 2000) ?? "") : String(value),
      });
    }
    attributes.push({ Attribute: "SearchBy", Value: "EmailAddress" });

    const { root, headers } = creds({ connection });
    const res = await providerCall(fetch, apiUrl(`${root}/Lead.Capture`), {
      method: "POST",
      headers,
      body: JSON.stringify(attributes),
    });
    if (!res.ok) return res.result;
    const data = (res.data ?? {}) as {
      Status?: string;
      Message?: { Id?: string; IsCreated?: boolean };
      ExceptionMessage?: string;
    };
    if (data.Status && data.Status !== "Success")
      return {
        ok: false,
        retry: false,
        code: res.status,
        error: `LeadSquared said: ${String(data.ExceptionMessage ?? data.Status).slice(0, 300)}`,
      };
    return {
      ok: true,
      code: res.status,
      result: {
        leadId: data.Message?.Id ?? null,
        created: data.Message?.IsCreated ?? null,
      },
    };
  },
);
