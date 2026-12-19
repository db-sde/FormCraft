import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { totp } from "../totp";

/**
 * Bug list group 12 against the real database (migration 169): who
 * counts as a paying customer, the Agency panel, staff invites that wait
 * for approval (HF-93), one code to approve and apply (D-6), pausing a
 * form with one code (D-5), and the operations dates (HF-95).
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
const workspaces: string[] = [];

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

async function workspace(
  name: string,
  owner: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const { data, error } = await admin
    .from("workspaces")
    .insert({
      name: `${name} ${runId}`,
      slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`,
      owner_id: owner,
      ...extra,
    } as never)
    .select("id")
    .single();
  if (error) throw error;
  workspaces.push(data!.id);
  return data!.id;
}

const RESET =
  "delete from private.restore_tests; delete from private.ops_drills; delete from private.access_reviews; delete from private.messages; delete from private.privacy_requests; delete from private.staff_invites; delete from private.change_requests; delete from private.staff_members; delete from private.ops_alerts where kind = 'restore_drill_failed';";

describeLocal("Staff portal fixes (bug list group 12, migration 169)", () => {
  let owner: Person;
  let approver: Person;
  let customer: Person;

  beforeAll(async () => {
    sql(RESET);
    owner = await person("owner", true);
    approver = await person("approver", true);
    customer = await person("customer", false);
    await admin.rpc("admin_bootstrap_owner", {
      p_user_id: owner.id,
      p_display_name: "Owner",
    });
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
  }, 90_000);

  afterAll(async () => {
    if (!local || !psqlAvailable) return;
    sql(RESET);
    sql(
      `update public.workspaces set kind = 'standard', agency_id = null where slug like '%-${runId}'; delete from public.agencies where name like '% ${runId}'; delete from public.workspaces where slug like '%-${runId}';`,
    );
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  it("counts an agency once: client workspaces and trials aren't paying customers (HF-92)", async () => {
    const before = (await call(owner, "admin_home")) as Result & { paying: number };
    const home = await workspace("Agency home", customer.id, { plan_id: "agency" });
    const { data: agency } = await admin
      .from("agencies")
      .insert({
        name: `Studio ${runId}`,
        owner_user_id: customer.id,
        home_workspace_id: home,
      })
      .select("id")
      .single();
    sql(
      `update public.workspaces set kind = 'agency_home', agency_id = '${agency!.id}' where id = '${home}'`,
    );
    for (const n of ["Client one", "Client two"]) {
      const id = await workspace(n, customer.id, { plan_id: "agency" });
      sql(
        `update public.workspaces set kind = 'client', agency_id = '${agency!.id}' where id = '${id}'`,
      );
    }
    // On the Agency plan, agency not set up yet: still listed.
    await workspace("Agency later", customer.id, { plan_id: "agency" });
    // A trial pays nothing yet.
    await workspace("Trialling", customer.id, {
      plan_id: "pro",
      trial_ends_at: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const after = (await call(owner, "admin_home")) as Result & {
      paying: number;
      client_workspaces: number;
    };
    expect(after.paying - before.paying).toBe(2);
    expect(after.client_workspaces).toBeGreaterThanOrEqual(2);

    const list = (await call(owner, "admin_list_customers", {
      p_query: runId,
      p_view: "paying",
    })) as Result & { counts: Record<string, number> };
    expect(list.counts).toMatchObject({ paying: 2, trial: 1, clients: 2 });

    const agencies = (await call(owner, "admin_list_agencies")) as Result & {
      agencies: { name: string; status: string }[];
    };
    const mine = agencies.agencies.filter((a) => a.name.endsWith(runId));
    expect(mine.map((a) => [a.name, a.status]).sort()).toEqual(
      [
        [`Agency later ${runId}`, "not_set_up"],
        [`Studio ${runId}`, "active"],
      ].sort(),
    );

    // The customer page's agency box (was STABLE, so its staff check failed).
    const box = (await call(owner, "admin_workspace_agency", {
      p_workspace_id: home,
    })) as Result & { kind: string; agency: { name: string } | null };
    expect(box.ok).toBe(true);
    expect(box.kind).toBe("agency_home");
    expect(box.agency?.name).toBe(`Studio ${runId}`);
  });

  it("every staff invite waits for a second person's approval (HF-93)", async () => {
    const result = await call(owner, "admin_create_staff_invite", {
      p_email: `support-${runId}@ops.example.com`,
      p_role: "support",
      p_display_name: "Sam",
      p_token_hash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      p_reason: "Covering the support queue",
    });
    expect(result).toMatchObject({ ok: true, needs_approval: true });
    // A reason is needed for every role now.
    const noReason = await call(owner, "admin_create_staff_invite", {
      p_email: `ro-${runId}@ops.example.com`,
      p_role: "read_only",
      p_display_name: "Rae",
      p_token_hash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      p_reason: "",
    });
    expect(noReason).toMatchObject({ ok: false, code: "reason_required" });
  });

  it("the approver applies with the same code (D-6), and a withdrawn request says when (HF-95)", async () => {
    const target = await workspace("Held", customer.id);
    const req = await call(owner, "admin_request_change", {
      p_action: "workspace.status",
      p_target_type: "workspace",
      p_target_id: target,
      p_payload: { status: "restricted", message: "" },
      p_reason: `Abuse report ${runId}`,
    });
    expect(
      await call(approver, "admin_decide_change", {
        p_id: req.id,
        p_approve: true,
        p_note: "",
      }),
    ).toEqual({ ok: true });
    const appliedDebug = await call(approver, "admin_apply", { p_request_id: req.id });
    console.log("DEBUG apply", JSON.stringify(appliedDebug));
    expect(appliedDebug).toMatchObject({
      ok: true,
    });
    const { data: ws } = await admin
      .from("workspaces")
      .select("status")
      .eq("id", target)
      .single();
    expect(ws!.status).toBe("restricted");

    const other = await call(owner, "admin_request_change", {
      p_action: "workspace.status",
      p_target_type: "workspace",
      p_target_id: target,
      p_payload: { status: "active", message: "" },
      p_reason: `Changed my mind ${runId}`,
    });
    expect(await call(owner, "admin_withdraw_change", { p_id: other.id })).toMatchObject({
      ok: true,
    });
    expect(
      sql(
        `select status, decided_at is not null from private.change_requests where id = '${other.id}'`,
      ),
    ).toBe("withdrawn|t");
  });

  it("pausing a form takes one staff member's own code, no second person (D-5)", async () => {
    const ws = await workspace("Pausable", customer.id);
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: ws,
        title: "Survey",
        slug: `pause-${runId}`,
        created_by: customer.id,
      })
      .select("id")
      .single();
    const requests = Number(sql("select count(*) from private.change_requests"));
    expect(
      await call(owner, "admin_pause_form", {
        p_form_id: form!.id,
        p_pause: true,
        p_reason: `Reported for phishing ${runId}`,
      }),
    ).toMatchObject({ ok: true });
    expect(Number(sql("select count(*) from private.change_requests"))).toBe(requests);
    expect(
      sql(
        `select staff_paused_at is not null from public.forms where id = '${form!.id}'`,
      ),
    ).toBe("t");
  });

  it("a failed restore drill raises an alert; a practice review keeps the schedule (HF-95)", async () => {
    const failed = await call(owner, "admin_record_restore_test", {
      p_backup_time: new Date().toISOString(),
      p_restored_to: "staging copy",
      p_checks: "Row counts did not match",
      p_evidence_url: "",
      p_succeeded: false,
    });
    expect(failed).toMatchObject({ ok: true });
    expect(
      sql(
        "select count(*) from private.ops_alerts where kind = 'restore_drill_failed' and resolved_at is null",
      ),
    ).toBe("1");

    const due = (
      (await call(owner, "admin_access_review")) as Result & { due_at: string }
    ).due_at;
    const active = sql(
      "select string_agg(user_id::text, ',') from private.staff_members where status = 'active'",
    ).split(",");
    expect(
      await call(owner, "admin_record_access_review", {
        p_reviewed: active,
        p_notes: "Trying the form",
        p_practice: true,
      }),
    ).toMatchObject({ ok: true });
    expect(
      ((await call(owner, "admin_access_review")) as Result & { due_at: string }).due_at,
    ).toBe(due);
  });
});
