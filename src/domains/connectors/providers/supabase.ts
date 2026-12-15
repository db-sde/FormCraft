import { SupabaseSettings, type Choice, type FieldInfo } from "../catalog";
import { providerCall, registerAction } from "../framework";
import { loadSync, mappingProblem } from "../links";
import { apiUrl, keyCall, keyValue, refusedKey, required } from "./keyed";
import { byName, type ApiCtx, type ProviderAdapter } from "./shared";

/**
 * Supabase, P2 spec 1: a row in a table of the owner's own project,
 * through its REST API (PostgREST). Rows are upserted on a unique column
 * holding the response ID (`on_conflict` + `resolution=merge-duplicates`),
 * so retries and edits update the same row. Tables and columns come from
 * the API's own OpenAPI description, which needs a secret key.
 */

/** A project's address: Haikuform only sends to supabase.co projects. */
const PROJECT = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/;

function creds(ctx: Pick<ApiCtx, "connection">) {
  const key = keyValue(ctx.connection, "apiKey");
  return {
    rest: `${keyValue(ctx.connection, "url")}/rest/v1`,
    headers: {
      apikey: key,
      // Older JWT keys also go as the bearer; new sb_ keys only as apikey.
      ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
    },
  };
}

type OpenApi = {
  definitions?: Record<
    string,
    {
      required?: string[];
      properties?: Record<string, { format?: string; type?: string; default?: unknown }>;
    }
  >;
};

async function describe(ctx: ApiCtx): Promise<OpenApi> {
  const { rest, headers } = creds(ctx);
  return keyCall<OpenApi>(ctx, `${rest}/`, {
    headers: { ...headers, accept: "application/openapi+json" },
  });
}

export const supabase: ProviderAdapter = {
  async choices(ctx, source) {
    if (source !== "tables") return [];
    const api = await describe(ctx);
    return Object.keys(api.definitions ?? {})
      .map((name): Choice => ({ id: name, name }))
      .sort(byName);
  },
  async fields(ctx, settings) {
    const table = (settings as { table?: string }).table;
    if (!table) return [];
    const def = (await describe(ctx)).definitions?.[table];
    if (!def) return [];
    const needed = new Set(def.required ?? []);
    return Object.entries(def.properties ?? {}).map(([name, col]): FieldInfo => ({
      key: name,
      label: name,
      type: col.format ?? col.type ?? "text",
      required: needed.has(name) && col.default === undefined,
      supported: true,
    }));
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["url", "apiKey"]);
      if (!ok.ok) return ok;
      const url = values.url
        .trim()
        .toLowerCase()
        .replace(/\/rest\/v1\/?$/, "");
      const m = PROJECT.exec(url);
      if (!m)
        return {
          ok: false,
          message: "Use your project URL, like https://abcdefghijklmnopqrst.supabase.co.",
        };
      return {
        ok: true,
        settings: { url: `https://${m[1]}.supabase.co`, ref: m[1] },
        secrets: { apiKey: values.apiKey.trim() },
      };
    },
    async test(ctx) {
      try {
        await describe(ctx);
        return { ok: true, account: keyValue(ctx.connection, "ref") };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : refusedKey("supabase", "key"),
        };
      }
    },
  },
};

registerAction("supabase", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const settings = SupabaseSettings.safeParse(link.settings);
  if (!settings.success)
    return mappingProblem("Choose a table and the response ID column");
  const { table, matchField } = settings.data;
  const row: Record<string, unknown> = { ...fields, [matchField]: response.id };

  const { rest, headers } = creds({ connection });
  const res = await providerCall(
    fetch,
    apiUrl(
      `${rest}/${encodeURIComponent(table)}?on_conflict=${encodeURIComponent(matchField)}`,
    ),
    {
      method: "POST",
      headers: { ...headers, prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(row),
    },
  );
  if (!res.ok) return res.result;
  return { ok: true, code: res.status, result: { table } };
});
