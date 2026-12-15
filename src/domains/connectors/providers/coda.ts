import { CodaSettings, type FieldInfo } from "../catalog";
import { providerCall, registerAction } from "../framework";
import { loadSync, mappingProblem } from "../links";
import { apiUrl, keyCall, keyValue, refusedKey, required } from "./keyed";
import { byName, type ApiCtx, type ProviderAdapter } from "./shared";

/**
 * Coda, P2 spec 1: a row in a doc's table, upserted on the column that
 * holds the response ID (`keyColumns`), so retries and edits update it.
 * Coda answers 202 and writes the row a moment later. It allows 10
 * writes every 6 seconds: the worker spaces sends (maxPerMinute).
 */

const ROOT = "https://coda.io/apis/v1";
const auth = (ctx: Pick<ApiCtx, "connection">) => ({
  authorization: `Bearer ${keyValue(ctx.connection, "apiKey")}`,
});

type Item = { id: string; name: string };
type Column = Item & { calculated?: boolean; format?: { type?: string } };

export const coda: ProviderAdapter = {
  async choices(ctx, source, parent) {
    if (source === "docs") {
      const data = await keyCall<{ items?: Item[] }>(ctx, `${ROOT}/docs?limit=100`, {
        headers: auth(ctx),
      });
      return (data.items ?? []).map((d) => ({ id: d.id, name: d.name })).sort(byName);
    }
    if (source === "tables" && parent) {
      const data = await keyCall<{ items?: Item[] }>(
        ctx,
        `${ROOT}/docs/${encodeURIComponent(parent)}/tables?tableTypes=table&limit=100`,
        { headers: auth(ctx) },
      );
      return (data.items ?? []).map((t) => ({ id: t.id, name: t.name })).sort(byName);
    }
    return [];
  },
  async fields(ctx, settings) {
    const { docId, tableId } = settings as { docId?: string; tableId?: string };
    if (!docId || !tableId) return [];
    const data = await keyCall<{ items?: Column[] }>(
      ctx,
      `${ROOT}/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/columns?limit=100`,
      { headers: auth(ctx) },
    );
    return (data.items ?? []).map((c): FieldInfo => ({
      key: c.id,
      label: c.name,
      type: c.format?.type ?? "text",
      required: false,
      // A formula column can't be written.
      supported: !c.calculated,
    }));
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["apiKey"]);
      if (!ok.ok) return ok;
      return { ok: true, settings: {}, secrets: { apiKey: values.apiKey.trim() } };
    },
    async test(ctx) {
      try {
        const me = await keyCall<{ name?: string; loginId?: string }>(
          ctx,
          `${ROOT}/whoami`,
          {
            headers: auth(ctx),
          },
        );
        return { ok: true, account: me.loginId ?? me.name ?? "Coda" };
      } catch (error) {
        return {
          ok: false,
          reason:
            error instanceof Error ? error.message : refusedKey("coda", "API token"),
        };
      }
    },
  },
};

registerAction("coda", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const settings = CodaSettings.safeParse(link.settings);
  if (!settings.success)
    return mappingProblem("Choose a doc, a table and the response ID column");
  const { docId, tableId, matchField } = settings.data;
  const cells = [
    { column: matchField, value: response.id },
    ...Object.entries(fields)
      .filter(([column]) => column !== matchField)
      .map(([column, value]) => ({ column, value })),
  ];
  const res = await providerCall(
    fetch,
    apiUrl(
      `${ROOT}/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`,
    ),
    {
      method: "POST",
      headers: auth({ connection }),
      body: JSON.stringify({ rows: [{ cells }], keyColumns: [matchField] }),
    },
  );
  if (!res.ok) return res.result;
  const requestId = (res.data as { requestId?: string } | null)?.requestId ?? null;
  return { ok: true, code: res.status, result: { requestId } };
});
