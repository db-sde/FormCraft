import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { GET } from "@/app/api/embed/config/[slug]/route";
import { POST as event } from "@/app/api/embed/events/route";
import { DEFAULT_EXIT_CONFIG } from "@/domains/forms/exit-intent";

/**
 * Exit-intent popups (P3 spec 52) against the real database: what the
 * embed script may read about a form, the plan gate, the stored shape
 * and the counts.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const runId = crypto.randomUUID().slice(0, 8);
const slug = `exit-intent-${runId}`;
const schema = {
  schemaVersion: 1,
  meta: { title: "Pricing guide" },
  theme: { primaryColor: "#c43c26", backgroundColor: "#ffffff" },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [{ id: "q1", type: "email", order: 0, label: "Work email", settings: {} }],
  logic: [],
} as unknown as Json;

let userId: string;
let workspaceId: string;
let formId: string;

async function config(of = slug) {
  const res = await GET(new NextRequest(`http://localhost/api/embed/config/${of}`), {
    params: Promise.resolve({ slug: of }),
  });
  return {
    headers: res.headers,
    body: (await res.json()) as { status: string; exit: Record<string, unknown> | null },
  };
}

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `exit-intent-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  userId = user.user.id;
  const { data: workspace } = await admin
    .from("workspaces")
    .insert({ name: "Brightdesk", slug: `exit-intent-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = workspace!.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: userId, role: "owner" });
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Pricing guide",
      slug,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema });
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema,
  });
  if (publishError) throw publishError;
}, 60_000);

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("the embed settings route", () => {
  it("below Starter: the form's status, and no exit intent", async () => {
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    const { body, headers } = await config();
    expect(body).toEqual({ status: "live", exit: null });
    expect(headers.get("access-control-allow-origin")).toBe("*");
    expect(headers.get("cache-control")).toContain("s-maxage=60");
  });

  it("on Starter: the saved settings over the defaults, and nothing else", async () => {
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    expect((await config()).body.exit).toEqual(DEFAULT_EXIT_CONFIG);
    await admin
      .from("forms")
      .update({
        embed_config: {
          exit: { cap: "1d", include: ["/pricing*"], exclude: ["/checkout*"] },
        },
      })
      .eq("id", formId);
    const { body } = await config();
    expect(body.exit).toEqual({
      ...DEFAULT_EXIT_CONFIG,
      cap: "1d",
      include: ["/pricing*"],
      exclude: ["/checkout*"],
    });
    expect(Object.keys(body).sort()).toEqual(["exit", "status"]);
  });

  it("says when a form is closed, and knows nothing of other slugs", async () => {
    await admin
      .from("forms")
      .update({ closes_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", formId);
    expect((await config()).body.status).toBe("closed");
    await admin.from("forms").update({ closes_at: null }).eq("id", formId);
    expect((await config()).body.status).toBe("live");
    expect((await config(`nope-${runId}`)).body).toEqual({
      status: "missing",
      exit: null,
    });
    expect((await config("Bad Slug")).body.status).toBe("missing");
  });

  it("the database refuses settings of the wrong shape", async () => {
    for (const bad of [
      [],
      { exit: [] },
      { exit: { include: Array.from({ length: 21 }, (_, i) => `/p${i}`) } },
      { exit: { exclude: ["x".repeat(201)] } },
      { exit: { include: [3] } },
    ]) {
      const { error } = await admin
        .from("forms")
        .update({ embed_config: bad as unknown as Json })
        .eq("id", formId);
      expect(error, JSON.stringify(bad)).not.toBeNull();
    }
  });
});

describe("exit popup counts", () => {
  it("records opens and responses with the device, once per page view", async () => {
    const send = (body: object) =>
      event(
        new NextRequest("http://localhost/api/embed/events", {
          method: "POST",
          headers: {
            "user-agent": "Mozilla/5.0 (Macintosh)",
            "x-forwarded-for": "198.51.100.7",
          },
          body: JSON.stringify(body),
        }),
      );
    const base = { slug, mode: "popup", trigger: "exit", pageview: `pv${runId}` };
    await send({ ...base, event: "open", device: "phone" });
    await send({ ...base, event: "open", device: "phone" });
    await send({ ...base, event: "submit", device: "phone" });
    const { data } = await admin
      .from("analytics_events")
      .select("event_type, metadata")
      .eq("form_id", formId)
      .order("event_type");
    expect(data).toEqual([
      {
        event_type: "embed_opened",
        metadata: expect.objectContaining({ embed_trigger: "exit", device: "phone" }),
      },
      {
        event_type: "embed_submitted",
        metadata: expect.objectContaining({ embed_trigger: "exit", device: "phone" }),
      },
    ]);
  });
});
