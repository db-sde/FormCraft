import { MailerLiteSettings, type FieldInfo } from "../catalog";
import {
  noteSentFields,
  providerCall,
  registerAction,
  type ActionResult,
  type Connection,
} from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom } from "../mapping";
import { apiUrl, keyCall, keyValue, refusedKey, required } from "./keyed";
import {
  FULL_NAME_FIELD,
  hasConsent,
  marketingTags,
  NO_CONSENT,
  toE164,
  withNames,
} from "./marketing";
import type { ProviderAdapter } from "./shared";

/**
 * MailerLite, P2 spec 2 (the new API, connect.mailerlite.com, with the
 * owner's token). `POST /subscribers` creates or updates by email and
 * never removes groups or changes an existing subscriber's status, so
 * someone who unsubscribed stays so. New subscribers are "unconfirmed"
 * with double opt-in (MailerLite sends its confirmation email), else
 * "active". Tags are groups there: each tag is a group, made when
 * missing.
 */

const ROOT = "https://connect.mailerlite.com/api";
const token = (connection: Connection) => keyValue(connection, "apiKey");

type Group = { id: string; name: string };

async function allGroups(
  call: (
    path: string,
  ) => Promise<{ ok: true; data: unknown } | { ok: false; result: ActionResult }>,
): Promise<{ ok: true; groups: Group[] } | { ok: false; result: ActionResult }> {
  const groups: Group[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await call(`/groups?limit=100&page=${page}`);
    if (!res.ok) return res;
    const data = res.data as { data?: Group[]; meta?: { last_page?: number } };
    groups.push(...(data.data ?? []).map((g) => ({ id: String(g.id), name: g.name })));
    if (page >= (data.meta?.last_page ?? 1)) break;
  }
  return { ok: true, groups };
}

export const mailerlite: ProviderAdapter = {
  async choices(ctx, source) {
    if (source !== "groups") return [];
    const out: Group[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const data = await keyCall<{
        data?: { id: string; name: string; active_count?: number }[];
        meta?: { last_page?: number };
      }>(ctx, `${ROOT}/groups?limit=100&page=${page}`, {
        headers: { authorization: `Bearer ${token(ctx.connection)}` },
      });
      for (const g of data.data ?? [])
        out.push({
          id: String(g.id),
          name:
            typeof g.active_count === "number"
              ? `${g.name} · ${g.active_count.toLocaleString("en-US")} subscribers`
              : g.name,
        });
      if (page >= (data.meta?.last_page ?? 1)) break;
    }
    return out;
  },
  async fields(ctx) {
    const data = await keyCall<{ data?: { key: string; name: string; type: string }[] }>(
      ctx,
      `${ROOT}/fields?limit=100`,
      { headers: { authorization: `Bearer ${token(ctx.connection)}` } },
    );
    const fields: FieldInfo[] = (data.data ?? []).map((f) => ({
      key: f.key,
      label: f.key === "phone" ? `${f.name} (sent as +919822012345)` : f.name,
      type: f.type,
      required: false,
      supported: true,
    }));
    const keys = new Set(fields.map((f) => f.key));
    return keys.has("name") && keys.has("last_name")
      ? [FULL_NAME_FIELD, ...fields]
      : fields;
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["apiKey"]);
      if (!ok.ok) return ok;
      return { ok: true, settings: {}, secrets: { apiKey: values.apiKey.trim() } };
    },
    async test(ctx) {
      // The API has no "who am I": reading one group proves the token.
      try {
        await keyCall(ctx, `${ROOT}/groups?limit=1`, {
          headers: { authorization: `Bearer ${token(ctx.connection)}` },
        });
        return { ok: true, account: "MailerLite account" };
      } catch (error) {
        return {
          ok: false,
          reason:
            error instanceof Error ? error.message : refusedKey("mailerlite", "token"),
        };
      }
    },
  },
};

registerAction(
  "mailerlite",
  "sync_response",
  async (job, { admin, connection, fetch }) => {
    const loaded = await loadSync(admin, job);
    if (!loaded.ok) return loaded.result;
    const { link, response, fields } = loaded.input;
    const parsed = MailerLiteSettings.safeParse(link.settings);
    if (!parsed.success) return mappingProblem("Choose a group and the email answer");
    const settings = parsed.data;
    if (!hasConsent(response, settings)) return { ok: true, skipped: NO_CONSENT };
    const email = emailFrom(response, settings.emailSource);
    if (!email) return { ok: true, skipped: "No email address in the response" };
    noteSentFields(job, { ...fields, email });
    const headers = { authorization: `Bearer ${token(connection)}` };
    const call = (path: string, body?: unknown) =>
      providerCall(fetch, apiUrl(`${ROOT}${path}`), {
        method: body === undefined ? "GET" : "POST",
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

    // Whether they're new decides their status (and "already there").
    const found = await call(`/subscribers/${encodeURIComponent(email)}`);
    if (!found.ok && (found.result as { code?: number }).code !== 404)
      return found.result;
    const exists = found.ok;
    if (exists && !settings.updateExisting)
      return { ok: true, skipped: "Already on the list" };

    const groupIds = [settings.groupId];
    const tags = marketingTags(response, settings, 100);
    if (tags.length) {
      const listed = await allGroups(call);
      if (!listed.ok) return listed.result;
      for (const tag of tags) {
        let group = listed.groups.find((g) => g.name.toLowerCase() === tag.toLowerCase());
        if (!group) {
          const made = await call("/groups", { name: tag });
          if (!made.ok) return made.result;
          const id = (made.data as { data?: { id?: string } }).data?.id;
          if (!id) continue;
          group = { id: String(id), name: tag };
          listed.groups.push(group);
        }
        if (!groupIds.includes(group.id)) groupIds.push(group.id);
      }
    }

    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(withNames(fields, "name", "last_name"))) {
      if (key === "phone") {
        const phone = toE164(value);
        if (phone) values.phone = phone;
      } else values[key] = typeof value === "string" ? asText(value, 1000) : value;
    }
    const res = await call("/subscribers", {
      email,
      ...(Object.keys(values).length ? { fields: values } : {}),
      groups: groupIds,
      ...(exists ? {} : { status: settings.doubleOptIn ? "unconfirmed" : "active" }),
    });
    if (!res.ok) {
      const failure = res.result as Extract<ActionResult, { ok: false }>;
      if (!failure.retry && !failure.auth) {
        const listed = await allGroups(call);
        if (listed.ok && !listed.groups.some((g) => g.id === settings.groupId))
          return { ...failure, missing: true, error: "The MailerLite group was deleted" };
      }
      return failure;
    }
    return {
      ok: true,
      code: res.status,
      result: {
        subscriberId: (res.data as { data?: { id?: string } }).data?.id ?? null,
        status: exists
          ? "Updated"
          : settings.doubleOptIn
            ? "Waiting for confirmation"
            : "Added",
      },
    } satisfies ActionResult;
  },
);
