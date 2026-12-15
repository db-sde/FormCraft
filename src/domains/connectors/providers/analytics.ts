import { MixpanelSettings, SegmentSettings } from "../catalog";
import { providerCall, registerAction, type ActionResult } from "../framework";
import { loadSync, mappingProblem } from "../links";
import { resolveSource } from "../mapping";
import { apiUrl, basicAuth, keyValue, refusedKey, required } from "./keyed";
import type { ApiCtx, ProviderAdapter } from "./shared";

/**
 * Segment and Mixpanel, P2 spec 1: one event per response, its
 * properties the answers the owner mapped (typed property names). Each
 * delivery has its own ID — Segment's messageId, Mixpanel's $insert_id —
 * so a retry is dropped as a repeat. An edit (spec 6) sends the event
 * again as "<name> (edited)" rather than counting a second submission.
 */

/** Names an event property can have; ours are reserved. */
export const PROPERTY_NAME = /^[A-Za-z_$][A-Za-z0-9_ .$-]{0,59}$/;
export const RESERVED_PROPERTIES = new Set([
  "response_id",
  "form_id",
  "form_title",
  "time",
  "distinct_id",
  "$insert_id",
  "token",
]);

const NOOP = {
  async choices() {
    return [];
  },
  async fields() {
    return [];
  },
};

function eventName(name: string, event: string): string {
  return event === "response.updated" ? `${name} (edited)`.slice(0, 120) : name;
}

// --- Segment ------------------------------------------------------------------

const SEGMENT_HOST = {
  us: "https://api.segment.io/v1",
  eu: "https://events.eu1.segmentapis.com/v1",
};
const segmentRoot = (c: ApiCtx["connection"]) =>
  keyValue(c, "region") === "eu" ? SEGMENT_HOST.eu : SEGMENT_HOST.us;

export const segment: ProviderAdapter = {
  ...NOOP,
  keys: {
    prepare(values) {
      const ok = required(values, ["writeKey"]);
      if (!ok.ok) return ok;
      const writeKey = values.writeKey.trim();
      // Segment has no call that checks a write key: the format, then a test send.
      if (!/^[A-Za-z0-9]{16,64}$/.test(writeKey))
        return { ok: false, message: "That doesn't look like a Segment write key." };
      return {
        ok: true,
        settings: { region: values.region === "eu" ? "eu" : "us" },
        secrets: { writeKey },
      };
    },
    async test(ctx) {
      return {
        ok: true,
        account:
          keyValue(ctx.connection, "region") === "eu" ? "EU workspace" : "US workspace",
      };
    },
  },
};

registerAction("segment", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const settings = SegmentSettings.safeParse(link.settings);
  if (!settings.success) return mappingProblem("Name the event");
  const user = settings.data.userSource
    ? resolveSource(response, settings.data.userSource)
    : null;
  const who =
    typeof user === "string" && user.trim()
      ? { userId: user.trim().slice(0, 200) }
      : { anonymousId: response.id };
  const headers = { authorization: basicAuth(keyValue(connection, "writeKey")) };
  const root = segmentRoot(connection);
  const timestamp = response.completedAt ?? new Date().toISOString();
  const res = await providerCall(fetch, apiUrl(`${root}/track`), {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...who,
      event: eventName(settings.data.eventName, job.event),
      messageId: `hk-${job.id}`,
      timestamp,
      properties: {
        ...fields,
        response_id: response.id,
        form_id: response.form.id,
        form_title: response.form.title,
      },
    }),
  });
  if (!res.ok) return res.result;
  if (settings.data.identify && Object.keys(fields).length) {
    const identified = await providerCall(fetch, apiUrl(`${root}/identify`), {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...who,
        messageId: `hk-${job.id}-id`,
        timestamp,
        traits: fields,
      }),
    });
    if (!identified.ok) return identified.result;
  }
  return { ok: true, code: res.status, result: { messageId: `hk-${job.id}` } };
});

// --- Mixpanel -----------------------------------------------------------------

const MIXPANEL_HOST: Record<string, string> = {
  us: "https://api.mixpanel.com",
  eu: "https://api-eu.mixpanel.com",
  in: "https://api-in.mixpanel.com",
};
const mixpanelRoot = (c: ApiCtx["connection"]) =>
  MIXPANEL_HOST[keyValue(c, "region")] ?? MIXPANEL_HOST.us;
const REGION_NAME: Record<string, string> = { us: "US", eu: "EU", in: "India" };

export const mixpanel: ProviderAdapter = {
  ...NOOP,
  keys: {
    prepare(values) {
      const ok = required(values, ["token"]);
      if (!ok.ok) return ok;
      const token = values.token.trim();
      if (!/^[A-Za-z0-9]{16,64}$/.test(token))
        return { ok: false, message: "That doesn't look like a Mixpanel project token." };
      const region = ["us", "eu", "in"].includes(values.region) ? values.region : "us";
      return { ok: true, settings: { region }, secrets: { token } };
    },
    async test(ctx) {
      // An empty import: refused tokens get 401, a wrong region 403.
      const res = await providerCall(
        ctx.fetch,
        apiUrl(`${mixpanelRoot(ctx.connection)}/import?strict=1`),
        {
          method: "POST",
          headers: { authorization: basicAuth(keyValue(ctx.connection, "token")) },
          body: "[]",
        },
      );
      const code = res.ok
        ? res.status
        : (res.result as Extract<ActionResult, { ok: false }>).code;
      if (code === 401)
        return { ok: false, reason: refusedKey("mixpanel", "project token") };
      if (code === 403)
        return {
          ok: false,
          reason:
            "Mixpanel keeps this project's data in another region. Choose its data residency.",
        };
      if (!res.ok && (code === undefined || code >= 500))
        return { ok: false, reason: "Couldn't reach Mixpanel. Try again in a minute." };
      return {
        ok: true,
        account: `${REGION_NAME[keyValue(ctx.connection, "region")] ?? "US"} project`,
      };
    },
  },
};

registerAction("mixpanel", "sync_response", async (job, { admin, connection, fetch }) => {
  const loaded = await loadSync(admin, job);
  if (!loaded.ok) return loaded.result;
  const { link, response, fields } = loaded.input;
  const settings = MixpanelSettings.safeParse(link.settings);
  if (!settings.success) return mappingProblem("Name the event");
  const user = settings.data.userSource
    ? resolveSource(response, settings.data.userSource)
    : null;
  const time = Date.parse(response.completedAt ?? "") || Date.now();
  const res = await providerCall(
    fetch,
    apiUrl(`${mixpanelRoot(connection)}/import?strict=1`),
    {
      method: "POST",
      headers: { authorization: basicAuth(keyValue(connection, "token")) },
      body: JSON.stringify([
        {
          event: eventName(settings.data.eventName, job.event),
          properties: {
            ...fields,
            time,
            distinct_id:
              typeof user === "string" && user.trim()
                ? user.trim().slice(0, 200)
                : response.id,
            // The job's id: 36 characters, letters, digits and dashes.
            $insert_id: job.id,
            response_id: response.id,
            form_id: response.form.id,
            form_title: response.form.title,
          },
        },
      ]),
    },
  );
  // A 400 carries Mixpanel's reason (which property), kept by providerCall.
  if (!res.ok) return res.result;
  const data = res.data as { num_records_imported?: number } | null;
  return {
    ok: true,
    code: res.status,
    result: { imported: data?.num_records_imported ?? null },
  };
});
