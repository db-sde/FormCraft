import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createApiKey } from "@/domains/api/keys";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";

/**
 * The /api/v1 surface Zapier and Make use (P2.13), over HTTP: a key
 * authenticates its own workspace only, lists live forms, returns sample
 * responses, and subscribes / unsubscribes a REST hook — which is an
 * ordinary signed webhook endpoint underneath.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "API form" },
  theme: {
    primaryColor: "#1f1f1f",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: "Name",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

test("Zapier/Make: authenticate, list forms, sample, subscribe and unsubscribe", async ({
  request,
  baseURL,
}) => {
  const owner = await createConfirmedUser("e2e-api");
  const other = await createConfirmedUser("e2e-api-other");
  try {
    const { formId } = await createPublishedForm(owner, schema);
    const { formId: foreignFormId } = await createPublishedForm(other, schema);
    const admin = adminClient();
    const { data: ws } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    await admin
      .from("workspaces")
      .update({ plan_id: "business" })
      .eq("id", ws!.workspace_id);
    const { key } = await createApiKey(admin, {
      workspaceId: ws!.workspace_id,
      name: "Zapier",
      createdBy: owner.userId,
    });
    const auth = { Authorization: `Bearer ${key}` };

    expect((await request.get("/api/v1/me")).status()).toBe(401);
    // A malformed id doesn't skip the key check (QA FC16-A01).
    const malformed = await request.get("/api/v1/forms/not-a-uuid");
    expect(malformed.status()).toBe(401);
    expect(malformed.headers()["x-ratelimit-limit"]).toBe("30");
    // Every error carries the whole set (QA FC15-04): the 401 says what's
    // left; a 405 names what the endpoint takes; a 404 is counted too.
    const ip = { "x-forwarded-for": "203.0.113.41" };
    const noKey = await request.get("/api/v1/me", { headers: ip });
    expect(Number(noKey.headers()["x-ratelimit-remaining"])).toBeLessThan(30);
    expect(noKey.headers()["x-ratelimit-reset"]).toBeTruthy();
    const put = await request.put("/api/v1/me", { headers: ip });
    expect(put.status()).toBe(405);
    expect(put.headers()["allow"]).toBe("GET");
    expect(put.headers()["x-ratelimit-remaining"]).toBeTruthy();
    const keyedDelete = await request.delete("/api/v1/forms", { headers: auth });
    expect(keyedDelete.status()).toBe(405);
    expect(keyedDelete.headers()["x-ratelimit-limit"]).not.toBe("30");
    const nope = await request.get("/api/v1/nope", { headers: ip });
    expect(nope.status()).toBe(404);
    expect(nope.headers()["x-ratelimit-limit"]).toBe("30");
    // Wrong keys from one address are throttled after 30 a minute (FC15-03).
    let throttled = null;
    for (let i = 0; i < 40 && !throttled; i += 1) {
      const res = await request.get("/api/v1/me", {
        headers: {
          Authorization: `Bearer fc_live_${"x".repeat(40)}${i}`,
          "x-forwarded-for": "203.0.113.77",
        },
      });
      if (res.status() === 429) throttled = res;
      else expect(res.status()).toBe(401);
    }
    expect(throttled?.headers()["retry-after"]).toBe("60");
    const me = await request.get("/api/v1/me", { headers: auth });
    expect(me.status()).toBe(200);
    expect((await me.json()).workspace.id).toBe(ws!.workspace_id);

    const forms = await (await request.get("/api/v1/forms", { headers: auth })).json();
    expect(forms.forms).toEqual([
      {
        id: formId,
        title: "API form",
        archived: false,
        published: true,
        // For pickers such as the WordPress plugin (P1 spec 6).
        name: "API form",
        slug: expect.stringMatching(/^e2e-form-/),
        status: "live",
        url: expect.stringMatching(/\/f\/e2e-form-/),
        updated_at: expect.any(String),
      },
    ]);
    // On the app's own address (the server's NEXT_PUBLIC_APP_URL), which
    // the Playwright config sets to the base URL: 3000 in CI.
    expect(forms.forms[0].url).toBe(`${baseURL}/f/${forms.forms[0].slug}`);
    const found = await (
      await request.get("/api/v1/forms?search=api%20f&limit=5", { headers: auth })
    ).json();
    expect(found.forms.map((f: { id: string }) => f.id)).toEqual([formId]);
    const none = await (
      await request.get("/api/v1/forms?search=100%25", { headers: auth })
    ).json();
    expect(none.forms).toEqual([]);
    expect((await request.get("/api/v1/forms?limit=0", { headers: auth })).status()).toBe(
      400,
    );

    // One completed response, then the sample has it in the delivery shape.
    const start = await request.post("/api/responses/start", { data: { formId } });
    const { responseId } = await start.json();
    await request.post(`/api/responses/${responseId}/complete`, {
      data: {
        clientRevision: 1,
        lastQuestionId: "q1",
        answers: { q1: "Ada" },
        idempotencyKey: crypto.randomUUID(),
      },
    });
    const sample = await (
      await request.get(`/api/v1/forms/${formId}/responses?limit=3`, { headers: auth })
    ).json();
    expect(sample.next_cursor).toBeNull();
    expect(sample.data[0]).toMatchObject({
      eventType: "response.completed",
      formId,
      responseId,
      answers: { q1: "Ada" },
    });
    expect(
      (
        await request.get(`/api/v1/forms/${foreignFormId}/responses`, { headers: auth })
      ).status(),
    ).toBe(404);

    // A second response pages newest-first, one at a time.
    const { responseId: secondId } = await (
      await request.post("/api/responses/start", { data: { formId } })
    ).json();
    await request.post(`/api/responses/${secondId}/complete`, {
      data: {
        clientRevision: 1,
        lastQuestionId: "q1",
        answers: { q1: "Grace" },
        idempotencyKey: crypto.randomUUID(),
      },
    });
    const page1 = await (
      await request.get(`/api/v1/forms/${formId}/responses?limit=1`, { headers: auth })
    ).json();
    expect(page1.data.map((r: { responseId: string }) => r.responseId)).toEqual([
      secondId,
    ]);
    expect(page1.next_cursor).toEqual(expect.any(String));
    const page2 = await (
      await request.get(
        `/api/v1/forms/${formId}/responses?limit=1&cursor=${page1.next_cursor}`,
        { headers: auth },
      )
    ).json();
    expect(page2.data.map((r: { responseId: string }) => r.responseId)).toEqual([
      responseId,
    ]);
    expect(page2.next_cursor).toBeNull();

    // One response by id, and the form with its live schema.
    const one = await request.get(`/api/v1/responses/${responseId}`, { headers: auth });
    expect((await one.json()).answers).toEqual({ q1: "Ada" });
    const formDetail = await (
      await request.get(`/api/v1/forms/${formId}`, { headers: auth })
    ).json();
    expect(formDetail.published.schema.questions[0].id).toBe("q1");

    // A read-only key can't subscribe.
    const { key: readOnly } = await createApiKey(admin, {
      workspaceId: ws!.workspace_id,
      name: "Reader",
      createdBy: owner.userId,
      scopes: ["forms:read", "responses:read"],
    });
    expect(
      (
        await request.post("/api/v1/hooks", {
          headers: { Authorization: `Bearer ${readOnly}` },
          data: { formId, url: "https://hooks.zapier.example/catch/9" },
        })
      ).status(),
    ).toBe(403);

    const created = await request.post("/api/v1/hooks", {
      headers: auth,
      data: { formId, url: "https://hooks.zapier.example/catch/1", source: "zapier" },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const { data: hook } = await admin
      .from("webhook_endpoints")
      .select("kind, form_id")
      .eq("id", id)
      .single();
    expect(hook).toEqual({ kind: "zapier", form_id: formId });

    expect(
      (
        await request.post("/api/v1/hooks", {
          headers: auth,
          data: { formId: foreignFormId, url: "https://hooks.zapier.example/catch/2" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post("/api/v1/hooks", {
          headers: auth,
          data: { formId, url: "http://127.0.0.1/steal" },
        })
      ).status(),
    ).toBe(400);

    expect(
      (await request.delete(`/api/v1/hooks/${id}`, { headers: auth })).status(),
    ).toBe(204);
    const { data: gone } = await admin
      .from("webhook_endpoints")
      .select("id")
      .eq("id", id);
    expect(gone).toEqual([]);
  } finally {
    await deleteUser(other.userId);
    await deleteUser(owner.userId);
  }
});
