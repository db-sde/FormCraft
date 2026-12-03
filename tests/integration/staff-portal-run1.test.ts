import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  call,
  canRunLocally,
  clearStaff,
  person,
  sql,
  staffTeam,
  type Person,
} from "./staff-helpers";

/**
 * Staff portal QA run 1 (migration 96, 3 Dec 2026) against the real
 * database: re-enabling staff, requests checked when they're made, a
 * reason to reject, withdrawing, expiry and sign-in events in the audit
 * trail, and cancelling a notice withdrawing its request.
 */
const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);

describe.skipIf(!canRunLocally)("staff portal run 1 (migration 96)", () => {
  let owner: Person;
  let adminStaff: Person;
  let support: Person;

  const ask = (by: Person, action: string, target: Person, payload = {}) =>
    call(by, "admin_request_change", {
      p_action: action,
      p_target_type: "staff",
      p_target_id: target.id,
      p_payload: payload,
      p_reason: `Test ${action} ${runId}`,
    });

  /** Owner asks, the admin approves, the owner applies. */
  async function through(action: string, target: Person, payload = {}) {
    const req = await ask(owner, action, target, payload);
    expect(req).toMatchObject({ ok: true });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: req.id,
        p_approve: true,
        p_note: "",
      }),
    ).toEqual({ ok: true });
    return call(owner, "admin_apply_staff_change", { p_request_id: req.id });
  }

  const status = (p: Person) =>
    sql(`select status from private.staff_members where user_id = '${p.id}'`);

  beforeAll(async () => {
    owner = await person("r1-owner", runId, { mfa: true });
    adminStaff = await person("r1-admin", runId, { mfa: true });
    support = await person("r1-support", runId, { mfa: true });
    await staffTeam(owner, [
      { person: adminStaff, role: "admin" },
      { person: support, role: "support" },
    ]);
  });

  afterAll(async () => {
    clearStaff();
    for (const id of [owner?.id, adminStaff?.id, support?.id])
      if (id) await admin.auth.admin.deleteUser(id);
  });

  it("disables and re-enables someone, and refuses changes that make no sense", async () => {
    expect(await through("staff.disable", support)).toEqual({ ok: true });
    expect(status(support)).toBe("disabled");

    // Nothing to do to a disabled account but re-enable it (AR1-01/02).
    expect(await ask(owner, "staff.set_role", support, { role: "admin" })).toEqual({
      ok: false,
      code: "invalid",
      why: "staff_disabled",
    });
    expect(await ask(owner, "staff.disable", support)).toEqual({
      ok: false,
      code: "invalid",
      why: "already_disabled",
    });

    expect(await through("staff.enable", support)).toEqual({ ok: true });
    expect(status(support)).toBe("active");
    expect(
      sql(
        `select disabled_at is null from private.staff_members where user_id = '${support.id}'`,
      ),
    ).toBe("t");
    expect(await ask(owner, "staff.enable", support)).toEqual({
      ok: false,
      code: "invalid",
      why: "already_active",
    });
    expect(await ask(owner, "staff.set_role", support, { role: "support" })).toEqual({
      ok: false,
      code: "invalid",
      why: "no_change",
    });

    // The apply is logged with who asked and who approved.
    const applied = sql(
      `select details->>'requested_by' || ':' || (details->>'approved_by') from private.platform_audit_log
        where action = 'staff.enable' and outcome = 'succeeded' order by id desc limit 1`,
    );
    expect(applied).toBe(`${owner.id}:${adminStaff.id}`);
  });

  it("refuses changes to one's own account and a second open request (AR1-13/14)", async () => {
    expect(await ask(owner, "staff.set_role", owner, { role: "admin" })).toEqual({
      ok: false,
      code: "invalid",
      why: "self",
    });
    const first = await ask(owner, "staff.set_role", support, { role: "billing" });
    expect(first).toMatchObject({ ok: true });
    // Any open staff change on the same person counts.
    expect(await ask(owner, "staff.disable", support)).toEqual({
      ok: false,
      code: "invalid",
      why: "request_open",
    });
    expect(
      sql(
        `select count(*) from private.platform_audit_log where action = 'change.requested'
          and outcome = 'denied' and target_id = '${support.id}'`,
      ),
    ).not.toBe("0");

    // Only the person who asked can withdraw it; then it can't be decided.
    expect(
      await call(adminStaff, "admin_withdraw_change", { p_id: first.id }),
    ).toMatchObject({ ok: false });
    expect(await call(owner, "admin_withdraw_change", { p_id: first.id })).toEqual({
      ok: true,
    });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: first.id,
        p_approve: true,
        p_note: "",
      }),
    ).toEqual({ ok: false, code: "not_pending" });
  });

  it("needs a reason to reject, and shows who decided (AR1-04)", async () => {
    const req = await ask(owner, "staff.set_role", support, { role: "billing" });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: req.id,
        p_approve: false,
        p_note: "no",
      }),
    ).toEqual({ ok: false, code: "reason_required" });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: req.id,
        p_approve: false,
        p_note: "Billing is covered already",
      }),
    ).toEqual({ ok: true });
    const list = await call(owner, "admin_list_change_requests", {
      p_status: "rejected",
    });
    const mine = (
      list.requests as { id: string; decision_note: string; decided_by_name: string }[]
    ).find((r) => r.id === req.id);
    expect(mine).toMatchObject({
      decision_note: "Billing is covered already",
      decided_by_name: "admin",
    });
  });

  it("expires stale requests and writes each expiry to the audit trail (AR1-07)", async () => {
    const req = await ask(owner, "staff.set_role", support, { role: "billing" });
    sql(
      `update private.change_requests set expires_at = now() - interval '1 minute' where id = '${req.id}'`,
    );
    expect((await admin.rpc("ops_expire_change_requests")).data).toBe(1);
    expect(sql(`select status from private.change_requests where id = '${req.id}'`)).toBe(
      "expired",
    );
    expect(
      sql(
        `select (staff_id is null)::text || ':' || (details->>'action') from private.platform_audit_log
          where action = 'change.expired' and approval_id = '${req.id}'`,
      ),
    ).toBe("true:staff.set_role");
    // The operations job is the server's alone.
    expect((await owner.client.rpc("ops_expire_change_requests")).error).not.toBeNull();
  });

  it("logs sign-in events from the server only, and filters the trail (AR1-06/08)", async () => {
    expect(
      (
        await owner.client.rpc("staff_log_auth_event", {
          p_event: "staff.sign_in",
          p_outcome: "failed",
          p_email: owner.email,
          p_ip: "203.0.113.9",
          p_user_agent: "test",
          p_details: {},
        })
      ).error,
    ).not.toBeNull();
    const { error } = await admin.rpc("staff_log_auth_event", {
      p_event: "staff.sign_in",
      p_outcome: "failed",
      p_email: support.email.toUpperCase(),
      p_ip: "203.0.113.9",
      p_user_agent: "test",
      p_details: { step: "password" },
    });
    expect(error).toBeNull();
    expect(
      (
        await admin.rpc("staff_log_auth_event", {
          p_event: "staff.anything",
          p_outcome: "failed",
          p_email: "",
          p_ip: "",
          p_user_agent: "",
          p_details: {},
        })
      ).error,
    ).not.toBeNull();

    const trail = await call(owner, "admin_read_audit", {
      p_limit: 20,
      p_action: "sign_in",
      p_outcome: "failed",
    });
    const entries = trail.entries as {
      action: string;
      staff_name: string | null;
      ip: string;
      details: { email: string; step: string };
    }[];
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((e) => e.action === "staff.sign_in")).toBe(true);
    expect(entries[0]).toMatchObject({
      staff_name: "support",
      ip: "203.0.113.9",
      details: { email: support.email, step: "password" },
    });
    expect((trail.staff as { user_id: string }[]).map((s) => s.user_id)).toContain(
      owner.id,
    );

    const bySupport = await call(owner, "admin_read_audit", {
      p_limit: 50,
      p_staff: support.id,
    });
    expect(
      (bySupport.entries as { staff_id: string }[]).every(
        (e) => e.staff_id === support.id,
      ),
    ).toBe(true);
  });

  it("applies through one call with an optional note, kept only when it happens (AR1-04)", async () => {
    const req = await ask(owner, "staff.set_role", support, { role: "billing" });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: req.id,
        p_approve: true,
        p_note: "",
      }),
    ).toEqual({ ok: true });
    expect(
      await call(owner, "admin_apply", { p_request_id: req.id, p_note: "x".repeat(501) }),
    ).toEqual({ ok: false, code: "invalid", why: "note_too_long" });
    expect(
      await call(owner, "admin_apply", { p_request_id: req.id, p_note: "Ticket 77" }),
    ).toEqual({ ok: true });
    expect(
      sql(`select role from private.staff_members where user_id = '${support.id}'`),
    ).toBe("billing");
    expect(
      sql(
        `select reason from private.platform_audit_log
          where action = 'change.apply_note' and approval_id = '${req.id}'`,
      ),
    ).toBe("Ticket 77");
    // A second apply fails, and leaves no second note.
    expect(
      (await call(owner, "admin_apply", { p_request_id: req.id, p_note: "Again" })).ok,
    ).toBe(false);
    expect(
      sql(
        `select count(*) from private.platform_audit_log
          where action = 'change.apply_note' and approval_id = '${req.id}'`,
      ),
    ).toBe("1");
    // Back as it was, for the tests after this one.
    expect(await through("staff.set_role", support, { role: "support" })).toEqual({
      ok: true,
    });
  });

  it("names lock-outs in the trail (RT-05)", async () => {
    const { error } = await admin.rpc("staff_log_auth_event", {
      p_event: "staff.locked_out",
      p_outcome: "denied",
      p_email: support.email,
      p_ip: "203.0.113.10",
      p_user_agent: "test",
      p_details: { step: "code", why: "wrong_codes" },
    });
    expect(error).toBeNull();
    expect(
      sql(
        `select details->>'why' from private.platform_audit_log
          where action = 'staff.locked_out' and staff_id = '${support.id}' order by id desc limit 1`,
      ),
    ).toBe("wrong_codes");
  });

  it("withdraws a notice's request when the notice is cancelled, and counts its audience (AR1-09/24)", async () => {
    const count = await call(owner, "admin_message_audience_count", {
      p_audience: { type: "all" },
    });
    expect(count).toMatchObject({ ok: true });
    expect(typeof count.recipients).toBe("number");

    const draft = await call(owner, "admin_message_draft", {
      p_kind: "service",
      p_subject: `Cancelled ${runId}`,
      p_body: "This notice is cancelled before it is sent.",
      p_audience: { type: "all" },
    });
    const req = await call(owner, "admin_request_change", {
      p_action: "message.send",
      p_target_type: "message",
      p_target_id: draft.id,
      p_payload: {
        kind: "service",
        subject: `Cancelled ${runId}`,
        body: "This notice is cancelled before it is sent.",
        audience: { type: "all" },
      },
      p_reason: "Testing cancel",
    });
    expect(req).toMatchObject({ ok: true });
    expect(await call(owner, "admin_message_cancel", { p_id: draft.id })).toEqual({
      ok: true,
    });
    expect(sql(`select status from private.change_requests where id = '${req.id}'`)).toBe(
      "withdrawn",
    );
  });
});
