import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { checkAvailability } from "@/domains/forms/availability";
import { totp } from "../totp";

/**
 * Migration 102 against the real database: staff pause a form (and the
 * database refuses its responses), preview it without counting, and
 * grant trials that end by themselves unless the customer pays.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q: string) =>
  execFileSync("psql", [DB_URL, "-tAq", "-v", "ON_ERROR_STOP=1", "-c", q], {
    encoding: "utf8",
  }).trim();
let psqlAvailable = true;
try {
  execFileSync("psql", ["--version"]);
} catch {
  psqlAvailable = false;
}
const local = /127\.0\.0\.1|localhost/.test(url);
const describeLocal = local && psqlAvailable ? describe : describe.skip;

const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
type Person = { id: string; email: string; client: SupabaseClient<Database> };
const people: Person[] = [];

async function person(name: string, mfa: boolean): Promise<Person> {
  const email = `${name}-${runId}@ops.example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  const { data } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  if (mfa) {
    const { data: factor } = await client.auth.mfa.enroll({ factorType: "totp" });
    await client.auth.mfa.challengeAndVerify({
      factorId: factor!.id,
      code: totp(factor!.totp.secret),
    });
  }
  const p = { id: data.user!.id, email, client };
  people.push(p);
  return p;
}

type Result = { ok: boolean; code?: string; [k: string]: unknown };
const call = async (p: Person, fn: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await p.client.rpc(fn as never, args as never);
  if (error) return { ok: false, code: "error", message: error.message } as Result;
  return data as unknown as Result;
};

describeLocal("Pause form, staff preview and trials (migration 102)", () => {
  let owner: Person;
  let approver: Person;
  let member: Person;
  let workspaceId: string;
  let formId: string;
  let versionId: string;

  /** Request (by the owner) → approve (by the admin) → apply (owner). */
  async function change(
    action: string,
    targetType: string,
    targetId: string,
    payload: Record<string, unknown>,
  ) {
    const req = await call(owner, "admin_request_change", {
      p_action: action,
      p_target_type: targetType,
      p_target_id: targetId,
      p_payload: payload,
      p_reason: `Test ${action} ${runId}`,
    });
    expect(req).toMatchObject({ ok: true });
    expect(
      await call(approver, "admin_decide_change", {
        p_id: req.id,
        p_approve: true,
        p_note: "ok",
      }),
    ).toEqual({ ok: true });
    return call(owner, "admin_apply_change", { p_request_id: req.id });
  }

  beforeAll(async () => {
    sql(
      "delete from private.restore_tests; delete from private.ops_drills; delete from private.access_reviews; delete from private.messages; delete from private.privacy_requests; delete from private.staff_invites; delete from private.change_requests; delete from private.staff_members;",
    );
    owner = await person("owner", true);
    approver = await person("approver", true);
    member = await person("member", false);
    await admin.rpc("admin_bootstrap_owner", {
      p_user_id: owner.id,
      p_display_name: "Owner",
    });
    // The approver joins as admin through a logged emergency (one owner).
    const add = await call(owner, "admin_request_change", {
      p_action: "staff.add",
      p_target_type: "staff",
      p_target_id: approver.id,
      p_payload: { role: "admin", display_name: "Approver" },
      p_reason: "Second approver for the test",
    });
    await call(owner, "admin_emergency_approve", {
      p_id: add.id,
      p_reason: "Only one approver exists in this test",
    });
    await call(owner, "admin_apply_staff_change", { p_request_id: add.id });

    const { data: ws } = await admin
      .from("workspaces")
      .insert({ name: `Acme ${runId}`, slug: `acme-${runId}`, owner_id: member.id })
      .select("id")
      .single();
    workspaceId = ws!.id;
    await admin
      .from("workspace_members")
      .insert({ workspace_id: workspaceId, user_id: member.id, role: "owner" });
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "Survey",
        slug: `acme-${runId}`,
        created_by: member.id,
      })
      .select("id")
      .single();
    formId = form!.id;
    const schema = {
      schemaVersion: 1,
      meta: { title: "Survey" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: [
        {
          id: "q1",
          type: "short_text",
          order: 0,
          label: "Name",
          required: false,
          settings: {},
        },
      ],
      logic: [],
    } as unknown as Json;
    await admin.rpc("publish_form_version", {
      target_form_id: formId,
      compiled_schema: schema,
    });
    versionId = (
      await admin
        .from("form_versions")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "published")
        .single()
    ).data!.id;
  }, 90_000);

  afterAll(async () => {
    if (!local || !psqlAvailable) return;
    sql(
      "delete from private.restore_tests; delete from private.ops_drills; delete from private.access_reviews; delete from private.messages; delete from private.privacy_requests; delete from private.staff_invites; delete from private.change_requests; delete from private.staff_members;",
    );
    if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  it("pauses a form: closed to visitors, refused by the database, told to its owners", async () => {
    const reason = `Reported for phishing ${runId}`;
    // Members can't pause or unpause it themselves.
    await member.client
      .from("forms")
      .update({ staff_paused_at: new Date().toISOString() })
      .eq("id", formId);
    expect(await checkAvailability(admin, formId)).toMatchObject({ open: true });
    // A reason is required; non-staff are refused.
    expect(
      await call(owner, "admin_pause_form", {
        p_form_id: formId,
        p_pause: true,
        p_reason: "no",
      }),
    ).toMatchObject({ ok: false, code: "reason_required" });
    expect(
      await call(member, "admin_pause_form", {
        p_form_id: formId,
        p_pause: true,
        p_reason: reason,
      }),
    ).toMatchObject({ ok: false });

    expect(
      await call(owner, "admin_pause_form", {
        p_form_id: formId,
        p_pause: true,
        p_reason: reason,
        p_message: "It asked for bank details.",
      }),
    ).toEqual({ ok: true });
    expect(
      await call(owner, "admin_pause_form", {
        p_form_id: formId,
        p_pause: true,
        p_reason: reason,
      }),
    ).toMatchObject({ ok: false, code: "already_paused" });

    expect(await checkAvailability(admin, formId)).toMatchObject({ open: false });
    const started = await admin
      .from("responses")
      .insert({ form_id: formId, form_version_id: versionId, status: "in_progress" });
    expect(started.error?.message).toContain("form_paused");
    // Members can't lift it either.
    await member.client.from("forms").update({ staff_paused_at: null }).eq("id", formId);
    const { data: form } = await admin
      .from("forms")
      .select("staff_paused_at, staff_pause_message")
      .eq("id", formId)
      .single();
    expect(form!.staff_paused_at).not.toBeNull();
    expect(form!.staff_pause_message).toBe("It asked for bank details.");

    const list = await call(owner, "admin_list_forms", { p_state: "paused" });
    expect(JSON.stringify(list)).toContain(formId);

    expect(
      await call(owner, "admin_pause_form", {
        p_form_id: formId,
        p_pause: false,
        p_reason: `Fixed by the owner ${runId}`,
      }),
    ).toEqual({ ok: true });
    expect(await checkAvailability(admin, formId)).toMatchObject({ open: true });
    const again = await admin
      .from("responses")
      .insert({ form_id: formId, form_version_id: versionId, status: "in_progress" })
      .select("id")
      .single();
    expect(again.error).toBeNull();

    const { data: told } = await admin
      .from("audit_logs")
      .select("action")
      .eq("workspace_id", workspaceId)
      .in("action", ["support.form_paused", "support.form_resumed"])
      .order("created_at");
    expect(told!.map((t) => t.action)).toEqual([
      "support.form_paused",
      "support.form_resumed",
    ]);
  });

  it("previews the live version without counting a view or a start", async () => {
    const before = sql(
      `select (select count(*) from public.analytics_events where form_id = '${formId}') || '/' ||
              (select count(*) from public.responses where form_id = '${formId}')`,
    );
    const preview = await call(owner, "admin_form_preview", { p_form_id: formId });
    expect(preview).toMatchObject({ ok: true, version: 1 });
    expect((preview.schema as { questions: unknown[] }).questions).toHaveLength(1);
    expect(
      sql(
        `select (select count(*) from public.analytics_events where form_id = '${formId}') || '/' ||
                (select count(*) from public.responses where form_id = '${formId}')`,
      ),
    ).toBe(before);
    expect(await call(member, "admin_form_preview", { p_form_id: formId })).toMatchObject(
      { ok: false },
    );
  });

  it("grants a trial that goes back to the plan before when it ends", async () => {
    sql(
      `update public.workspaces set plan_id = 'starter', entitlement_overrides = '{"members": 4}' where id = '${workspaceId}'`,
    );
    for (const [payload, code] of [
      [{ plan_id: "pro", trial_days: 31 }, "bad_trial_days"],
      [{ plan_id: "free", trial_days: 7 }, "trial_of_free"],
      [{ plan_id: "starter", trial_days: 7 }, "no_change"],
    ] as const) {
      const req = await call(owner, "admin_request_change", {
        p_action: "workspace.plan",
        p_target_type: "workspace",
        p_target_id: workspaceId,
        p_payload: payload,
        p_reason: `Trial test ${runId}`,
      });
      expect(req).toMatchObject({ ok: false, code: "invalid", why: code });
    }

    expect(
      await change("workspace.plan", "workspace", workspaceId, {
        plan_id: "pro",
        trial_days: 14,
      }),
    ).toEqual({ ok: true });
    const trial = await call(owner, "admin_workspace_trial", {
      p_workspace_id: workspaceId,
    });
    expect(trial).toMatchObject({
      ok: true,
      paying: false,
      trial: { return_plan_id: "starter" },
    });
    // Members can't end it or keep it.
    await member.client
      .from("workspaces")
      .update({ trial_ends_at: null })
      .eq("id", workspaceId);
    expect(
      sql(
        `select trial_ends_at is not null from public.workspaces where id = '${workspaceId}'`,
      ),
    ).toBe("t");
    const list = await call(owner, "admin_list_customers", { p_view: "trial" });
    expect(JSON.stringify(list)).toContain(workspaceId);

    // Not due yet: nothing happens. Due: back to Starter with its overrides.
    await admin.rpc("ops_end_trials");
    expect(sql(`select plan_id from public.workspaces where id = '${workspaceId}'`)).toBe(
      "pro",
    );
    sql(
      `update public.workspaces set trial_ends_at = now() - interval '1 minute' where id = '${workspaceId}'`,
    );
    await admin.rpc("ops_end_trials");
    expect(
      sql(
        `select plan_id || ' ' || entitlement_overrides::text || ' ' || (trial_ends_at is null)
           from public.workspaces where id = '${workspaceId}'`,
      ),
    ).toBe('starter {"members": 4} true');
    expect(
      sql(
        `select count(*) from public.audit_logs where workspace_id = '${workspaceId}' and action in ('support.trial_started', 'support.trial_ended')`,
      ),
    ).toBe("2");
  });

  it("keeps the plan when the customer starts paying during the trial", async () => {
    expect(
      await change("workspace.plan", "workspace", workspaceId, {
        plan_id: "pro",
        trial_days: 7,
      }),
    ).toEqual({ ok: true });
    sql(
      `insert into public.billing_subscriptions (workspace_id, provider, provider_subscription_id, plan_id, billing_interval, currency, status)
       values ('${workspaceId}', 'stripe', 'sub_${runId}', 'pro', 'month', 'usd', 'active')`,
    );
    await admin.rpc("ops_end_trials");
    expect(
      sql(
        `select plan_id || ' ' || (trial_ends_at is null) from public.workspaces where id = '${workspaceId}'`,
      ),
    ).toBe("pro true");
    // And a paying customer can't be put on a trial.
    const req = await call(owner, "admin_request_change", {
      p_action: "workspace.plan",
      p_target_type: "workspace",
      p_target_id: workspaceId,
      p_payload: { plan_id: "business", trial_days: 7 },
      p_reason: `Trial test ${runId}`,
    });
    expect(req).toMatchObject({ ok: false, code: "invalid", why: "already_paying" });
  });
});
