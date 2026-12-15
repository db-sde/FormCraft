import { ActiveCampaignSettings, type FieldInfo } from "../catalog";
import {
  noteSentFields,
  providerCall,
  registerAction,
  type ActionResult,
  type Connection,
} from "../framework";
import { asText, loadSync, mappingProblem } from "../links";
import { emailFrom } from "../mapping";
import { apiUrl, bareHost, keyCall, keyValue, refusedKey, required } from "./keyed";
import {
  FULL_NAME_FIELD,
  hasConsent,
  marketingTags,
  NO_CONSENT,
  toE164,
  withNames,
} from "./marketing";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * ActiveCampaign, P2 spec 2 (API v3, the owner's API URL and key). A
 * contact is synced by email (`contact/sync` creates or updates), added
 * to the list as active, then tagged; tags are created when missing and
 * never removed. Double opt-in is the list's own setting there. Custom
 * fields go in `fieldValues`.
 */

/** The account's API host: `<name>.api-us1.com` (or another number). */
export const AC_HOST = /^[a-z0-9][a-z0-9-]{0,62}\.api-us\d{1,2}\.com$/;

const root = (connection: Connection) => `https://${keyValue(connection, "host")}/api/3`;
const auth = (ctx: Pick<ApiCtx, "connection">) => ({
  "api-token": keyValue(ctx.connection, "apiKey"),
});

const BUILT_IN: FieldInfo[] = [
  FULL_NAME_FIELD,
  {
    key: "firstName",
    label: "First name",
    type: "text",
    required: false,
    supported: true,
  },
  { key: "lastName", label: "Last name", type: "text", required: false, supported: true },
  {
    key: "phone",
    label: "Phone (sent as +919822012345)",
    type: "text",
    required: false,
    supported: true,
  },
];
const UNSUPPORTED = new Set(["checkbox", "listbox"]);

export const activecampaign: ProviderAdapter = {
  async choices(ctx, source) {
    if (source !== "lists") return [];
    const data = await keyCall<{ lists?: { id: string; name: string }[] }>(
      ctx,
      `${root(ctx.connection)}/lists?limit=100`,
      { headers: auth(ctx) },
    );
    return (data.lists ?? []).map((l) => ({ id: String(l.id), name: l.name }));
  },
  async fields(ctx) {
    const data = await keyCall<{
      fields?: { id: string; title: string; type: string }[];
    }>(ctx, `${root(ctx.connection)}/fields?limit=100`, { headers: auth(ctx) });
    return [
      ...BUILT_IN,
      ...(data.fields ?? []).map((f) => ({
        key: `field.${f.id}`,
        label: f.title,
        type: f.type,
        required: false,
        supported: !UNSUPPORTED.has(f.type),
      })),
    ];
  },
  keys: {
    prepare(values) {
      const ok = required(values, ["url", "apiKey"]);
      if (!ok.ok) return ok;
      const host = bareHost(values.url);
      if (!AC_HOST.test(host))
        return {
          ok: false,
          message:
            "Use the API URL from Settings → Developer, like https://yourname.api-us1.com.",
        };
      return { ok: true, settings: { host }, secrets: { apiKey: values.apiKey.trim() } };
    },
    async test(ctx) {
      try {
        const me = await keyCall<{ user?: { email?: string; username?: string } }>(
          ctx,
          `${root(ctx.connection)}/users/me`,
          { headers: auth(ctx) },
        );
        return {
          ok: true,
          account: me.user?.email ?? me.user?.username ?? "ActiveCampaign",
        };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : refusedKey("activecampaign"),
        };
      }
    },
  },
};

registerAction(
  "activecampaign",
  "sync_response",
  async (job, { admin, connection, fetch }) => {
    const loaded = await loadSync(admin, job);
    if (!loaded.ok) return loaded.result;
    const { link, response, fields } = loaded.input;
    const parsed = ActiveCampaignSettings.safeParse(link.settings);
    if (!parsed.success) return mappingProblem("Choose a list and the email answer");
    const settings = parsed.data;
    if (!hasConsent(response, settings)) return { ok: true, skipped: NO_CONSENT };
    const email = emailFrom(response, settings.emailSource);
    if (!email) return { ok: true, skipped: "No email address in the response" };
    noteSentFields(job, { ...fields, email });
    const base = root(connection);
    const headers = auth({ connection });
    const call = (path: string, body?: unknown) =>
      providerCall(fetch, apiUrl(`${base}${path}`), {
        method: body === undefined ? "GET" : "POST",
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

    if (!settings.updateExisting) {
      const found = await call(`/contacts?email=${encodeURIComponent(email)}`);
      if (!found.ok) return found.result;
      if (((found.data as { contacts?: unknown[] }).contacts ?? []).length)
        return { ok: true, skipped: "Already on the list" };
    }

    const contact: Record<string, unknown> = { email };
    const fieldValues: { field: string; value: string }[] = [];
    for (const [key, value] of Object.entries(
      withNames(fields, "firstName", "lastName"),
    )) {
      if (key === "phone") {
        const phone = toE164(value);
        if (phone) contact.phone = phone;
      } else if (key.startsWith("field.")) {
        const text = asText(value, 1000);
        if (text !== null) fieldValues.push({ field: key.slice(6), value: text });
      } else contact[key] = asText(value, 255);
    }
    if (fieldValues.length) contact.fieldValues = fieldValues;
    const synced = await call("/contact/sync", { contact });
    if (!synced.ok) return synced.result;
    const contactId = (synced.data as { contact?: { id?: string } }).contact?.id;
    if (!contactId) return { ok: false, retry: true, error: "No contact ID came back" };

    const listed = await call("/contactLists", {
      contactList: {
        list: Number(settings.listId),
        contact: Number(contactId),
        status: 1,
      },
    });
    if (!listed.ok) {
      const failure = listed.result as Extract<ActionResult, { ok: false }>;
      if (!failure.retry && !failure.auth) {
        const list = await call(`/lists/${encodeURIComponent(settings.listId)}`);
        if (!list.ok && (list.result as { code?: number }).code === 404)
          return {
            ...failure,
            missing: true,
            error: "The ActiveCampaign list was deleted",
          };
      }
      return failure;
    }

    for (const tag of marketingTags(response, settings, 100)) {
      const search = await call(`/tags?search=${encodeURIComponent(tag)}`);
      if (!search.ok) return search.result;
      let tagId = (
        (search.data as { tags?: { id: string; tag: string }[] }).tags ?? []
      ).find((t) => t.tag.toLowerCase() === tag.toLowerCase())?.id;
      if (!tagId) {
        const made = await call("/tags", {
          tag: { tag, tagType: "contact", description: "Added by Haikuform" },
        });
        if (!made.ok) return made.result;
        tagId = (made.data as { tag?: { id?: string } }).tag?.id;
      }
      if (!tagId) continue;
      const tagged = await call("/contactTags", {
        contactTag: { contact: Number(contactId), tag: Number(tagId) },
      });
      // 422: the contact has the tag already.
      if (!tagged.ok && (tagged.result as { code?: number }).code !== 422)
        return tagged.result;
    }
    return {
      ok: true,
      code: synced.status,
      result: { contactId, status: "Added to the list" },
    } satisfies ActionResult;
  },
);
