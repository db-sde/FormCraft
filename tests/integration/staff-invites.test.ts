import { createHash, randomBytes } from "node:crypto";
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
 * Staff invite links (migration 94, decided 1 Dec 2026) against the real
 * database: owners invite; Owner and Admin invites wait for a second
 * person's approval; a link works once, for its email, for 48 hours; the
 * server-only accept makes the account staff and logs it.
 */
const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const madeUsers: string[] = [];

function token() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: createHash("sha256").update(raw).digest("hex") };
}

async function invite(
  by: Person,
  email: string,
  role: string,
  reason = "Covering the support queue",
): Promise<{ result: Record<string, unknown>; hash: string }> {
  const t = token();
  const result = await call(by, "admin_create_staff_invite", {
    p_email: email,
    p_role: role,
    p_display_name: `Invitee ${role}`,
    p_token_hash: t.hash,
    p_reason: reason,
  });
  return { result, hash: t.hash };
}

/** What the join page does: make the account, then accept. */
async function join(email: string, hash: string) {
  const { data } = await admin.auth.admin.createUser({
    email,
    password: `Pw-${crypto.randomUUID()}`,
    email_confirm: true,
  });
  madeUsers.push(data.user!.id);
  const { data: accepted } = await admin.rpc("staff_invite_accept", {
    p_token_hash: hash,
    p_user_id: data.user!.id,
  });
  return { userId: data.user!.id, accepted: accepted as { ok: boolean; code?: string } };
}

describe.skipIf(!canRunLocally)("staff invites (migration 94)", () => {
  let owner: Person;
  let adminStaff: Person;
  let support: Person;

  beforeAll(async () => {
    owner = await person("inv-owner", runId, { mfa: true });
    adminStaff = await person("inv-admin", runId, { mfa: true });
    support = await person("inv-support", runId, { mfa: true });
    await staffTeam(owner, [
      { person: adminStaff, role: "admin" },
      { person: support, role: "support" },
    ]);
  });

  /** Every invite needs a second person's approval (decided D-6). */
  async function approve(inviteId: unknown) {
    const request = sql(
      `select request_id from private.staff_invites where id = '${inviteId}'`,
    );
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: request,
        p_approve: true,
        p_note: "Known to us",
      }),
    ).toMatchObject({ ok: true });
  }

  afterAll(async () => {
    clearStaff();
    for (const id of [owner?.id, adminStaff?.id, support?.id, ...madeUsers])
      if (id) await admin.auth.admin.deleteUser(id);
  });

  it("a Support invite waits for approval too (D-6), then works once, for its email only", async () => {
    const email = `join-support-${runId}@staff-test.example.com`;
    expect((await invite(owner, email, "support", "")).result).toMatchObject({
      ok: false,
      code: "reason_required",
    });
    const { result, hash } = await invite(owner, email, "support");
    expect(result).toMatchObject({ ok: true, needs_approval: true });
    const early = await join(email, hash);
    expect(early.accepted).toMatchObject({ ok: false, code: "awaiting_approval" });
    await admin.auth.admin.deleteUser(early.userId);
    await approve(result.id);

    const { data: seen } = await admin.rpc("staff_invite_lookup", { p_token_hash: hash });
    expect(seen).toMatchObject({ ok: true, email, role: "support", status: "ready" });

    // A different account can't use it.
    const other = await join(`not-invited-${runId}@staff-test.example.com`, hash);
    expect(other.accepted).toMatchObject({ ok: false, code: "wrong_account" });

    const joined = await join(email, hash);
    expect(joined.accepted).toMatchObject({ ok: true, role: "support" });
    expect(
      sql(`select role from private.staff_members where user_id = '${joined.userId}'`),
    ).toBe("support");
    // Logged, and the link is spent.
    expect(
      sql(
        `select count(*) from private.platform_audit_log where action = 'staff.invite_accepted' and staff_id = '${joined.userId}'`,
      ),
    ).toBe("1");
    const { data: again } = await admin.rpc("staff_invite_lookup", {
      p_token_hash: hash,
    });
    expect(again).toMatchObject({ status: "used" });
  });

  it("an Admin invite waits for a second person's approval", async () => {
    const email = `join-admin-${runId}@staff-test.example.com`;
    expect((await invite(owner, email, "admin", "")).result).toMatchObject({
      ok: false,
      code: "reason_required",
    });
    const { result, hash } = await invite(owner, email, "admin", "New admin for ops");
    expect(result).toMatchObject({ ok: true, needs_approval: true });

    const early = await join(email, hash);
    expect(early.accepted).toMatchObject({ ok: false, code: "awaiting_approval" });
    await admin.auth.admin.deleteUser(early.userId);

    const request = sql(
      `select request_id from private.staff_invites where id = '${result.id}'`,
    );
    // The inviter can't approve it; another admin can.
    expect(
      await call(owner, "admin_decide_change", {
        p_id: request,
        p_approve: true,
        p_note: "",
      }),
    ).toMatchObject({ ok: false, code: "own_request" });
    expect(
      await call(adminStaff, "admin_decide_change", {
        p_id: request,
        p_approve: true,
        p_note: "Known to us",
      }),
    ).toMatchObject({ ok: true });

    const joined = await join(email, hash);
    expect(joined.accepted).toMatchObject({ ok: true, role: "admin" });
    expect(
      sql(`select status from private.change_requests where id = '${request}'`),
    ).toBe("executed");
  });

  it("only owners invite; a revoked or expired link doesn't work", async () => {
    // Support (and admins) can't manage staff at all.
    expect(
      (await invite(support, `x-${runId}@staff-test.example.com`, "read_only")).result,
    ).toMatchObject({ ok: false, code: "denied" });
    expect(
      (await invite(adminStaff, `y-${runId}@staff-test.example.com`, "read_only")).result,
    ).toMatchObject({ ok: false, code: "denied" });

    const revokedEmail = `join-revoked-${runId}@staff-test.example.com`;
    const revoked = await invite(owner, revokedEmail, "read_only");
    await approve(revoked.result.id);
    expect(
      await call(owner, "admin_revoke_staff_invite", { p_id: revoked.result.id }),
    ).toMatchObject({ ok: true });
    expect((await join(revokedEmail, revoked.hash)).accepted).toMatchObject({
      ok: false,
      code: "revoked",
    });

    const lateEmail = `join-late-${runId}@staff-test.example.com`;
    const late = await invite(owner, lateEmail, "read_only");
    await approve(late.result.id);
    sql(
      `update private.staff_invites set expires_at = now() - interval '1 minute' where id = '${late.result.id}'`,
    );
    expect((await join(lateEmail, late.hash)).accepted).toMatchObject({
      ok: false,
      code: "expired",
    });
  });

  it("refuses an email that already has an account, and a second open invite", async () => {
    expect(
      (await invite(owner, support.email, "admin", "Already staff")).result,
    ).toMatchObject({ ok: false, code: "account_exists" });
    const email = `join-twice-${runId}@staff-test.example.com`;
    const first = (await invite(owner, email, "read_only")).result;
    expect(first).toMatchObject({ ok: true });
    await approve(first.id);
    expect((await invite(owner, email, "read_only")).result).toMatchObject({
      ok: false,
      code: "invite_open",
    });
    // Listed for the Staff page.
    const list = await call(owner, "admin_list_staff_invites");
    expect(
      (list.invites as { email: string; status: string }[]).some(
        (i) => i.email === email && i.status === "ready",
      ),
    ).toBe(true);
  });

  it("the server-only functions refuse a signed-in user", async () => {
    const { error } = await owner.client.rpc(
      "staff_invite_lookup" as never,
      {
        p_token_hash: "0".repeat(64),
      } as never,
    );
    expect(error).not.toBeNull();
  });
});
