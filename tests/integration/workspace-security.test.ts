import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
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

vi.mock("server-only", () => ({}));

/**
 * SOC 2 groundwork (P2 spec 13) against the real database: the audit log
 * is append-only (no API writes; no updates; deletes only past a year or
 * with the workspace) and keeps the actor's type, email, IP and browser;
 * the nightly prune keeps a year (two on Agency); workspace security
 * settings end sessions and require 2FA; only admins read the summary;
 * staff read a customer's responses only after a reason, which the
 * customer sees in their own log.
 */
const describeLocal = canRunLocally ? describe : describe.skip;
const runId = crypto.randomUUID().slice(0, 8);
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let owner: Person;
let member: Person;
let staffOwner: Person;
let supportReader: Person;
let plainSupport: Person;
let workspaceId: string;
let agencyWorkspaceId: string;
let formId: string;

describeLocal("workspace security and the audit log", () => {
  beforeAll(async () => {
    owner = await person("sec-owner", runId, { mfa: false });
    member = await person("sec-member", runId, { mfa: false });
    staffOwner = await person("sec-staff", runId, { mfa: true });
    supportReader = await person("sec-reader", runId, { mfa: true });
    plainSupport = await person("sec-support", runId, { mfa: true });
    const { data: ws, error } = await admin
      .from("workspaces")
      .insert({
        name: "Lotus Dental",
        slug: `sec-${runId}`,
        owner_id: owner.id,
        plan_id: "business",
      })
      .select("id")
      .single();
    if (error) throw error;
    workspaceId = ws.id;
    const { data: agency } = await admin
      .from("workspaces")
      .insert({
        name: "Agency",
        slug: `sec-ag-${runId}`,
        owner_id: owner.id,
        plan_id: "agency",
      })
      .select("id")
      .single();
    agencyWorkspaceId = agency!.id;
    await admin.from("workspace_members").insert([
      { workspace_id: workspaceId, user_id: owner.id, role: "owner" },
      { workspace_id: workspaceId, user_id: member.id, role: "editor" },
      { workspace_id: agencyWorkspaceId, user_id: owner.id, role: "owner" },
    ]);
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "Intake",
        slug: `sec-${runId}`,
        created_by: owner.id,
      })
      .select("id")
      .single();
    formId = form!.id;
    await staffTeam(staffOwner, [
      { person: supportReader, role: "support_responses" },
      { person: plainSupport, role: "support" },
    ]);
  });

  afterAll(async () => {
    clearStaff();
    await admin.from("workspaces").delete().in("id", [workspaceId, agencyWorkspaceId]);
    for (const p of [owner, member, staffOwner, supportReader, plainSupport])
      await admin.auth.admin.deleteUser(p.id);
  });

  describe("the audit log", () => {
    it("can't be written, changed or deleted through the API", async () => {
      const { error: insertError } = await owner.client.from("audit_logs").insert({
        workspace_id: workspaceId,
        action: "form.published",
      });
      expect(insertError).not.toBeNull();
      const { data: entry } = await admin
        .from("audit_logs")
        .insert({
          workspace_id: workspaceId,
          actor_id: owner.id,
          action: "form.published",
        })
        .select("id, actor_type")
        .single();
      expect(entry!.actor_type).toBe("user");
      const { data: changed } = await owner.client
        .from("audit_logs")
        .update({ action: "form.deleted" })
        .eq("id", entry!.id)
        .select("id");
      expect(changed ?? []).toHaveLength(0);
      // Not even the server changes or deletes a recent entry.
      const { error: updateError } = await admin
        .from("audit_logs")
        .update({ action: "form.deleted" })
        .eq("id", entry!.id);
      expect(updateError?.message).toContain("can't be changed");
      const { error: deleteError } = await admin
        .from("audit_logs")
        .delete()
        .eq("id", entry!.id);
      expect(deleteError?.message).toContain("can't be deleted");
    });

    it("an account can still be deleted: its entries keep the email", async () => {
      const gone = await person("sec-gone", runId, { mfa: false });
      const { data: entry } = await admin
        .from("audit_logs")
        .insert({
          workspace_id: workspaceId,
          actor_id: gone.id,
          actor_email: gone.email,
          action: "member.left",
        })
        .select("id")
        .single();
      const { error } = await admin.auth.admin.deleteUser(gone.id);
      expect(error).toBeNull();
      const { data } = await admin
        .from("audit_logs")
        .select("actor_id, actor_email, action")
        .eq("id", entry!.id)
        .single();
      expect(data).toEqual({
        actor_id: null,
        actor_email: gone.email,
        action: "member.left",
      });
    });

    it("keeps a year, two on Agency", async () => {
      const old = (days: number) =>
        new Date(Date.now() - days * 86_400_000).toISOString();
      const { data: rows } = await admin
        .from("audit_logs")
        .insert([
          { workspace_id: workspaceId, action: "form.published", created_at: old(400) },
          { workspace_id: workspaceId, action: "form.published", created_at: old(200) },
          {
            workspace_id: agencyWorkspaceId,
            action: "form.published",
            created_at: old(400),
          },
          {
            workspace_id: agencyWorkspaceId,
            action: "form.published",
            created_at: old(800),
          },
        ])
        .select("id");
      const { error } = await admin.rpc("prune_audit_logs");
      expect(error).toBeNull();
      const { data: left } = await admin
        .from("audit_logs")
        .select("id")
        .in(
          "id",
          rows!.map((r) => r.id),
        );
      expect(left!.map((r) => r.id).sort()).toEqual([rows![1].id, rows![2].id].sort());
    });

    it("records sign-ins with the account's email, and nothing for unknown emails", async () => {
      const { auditSignIn } = await import("@/domains/audit/user");
      await auditSignIn(admin, owner.email.toUpperCase(), "auth.sign_in_failed");
      await auditSignIn(admin, `nobody-${runId}@example.com`, "auth.sign_in_failed");
      const { data } = await admin
        .from("audit_logs")
        .select("action, outcome, actor_email, workspace_id")
        .eq("action", "auth.sign_in_failed")
        .in("workspace_id", [workspaceId, agencyWorkspaceId]);
      expect(data).toHaveLength(2);
      expect(data![0]).toMatchObject({ outcome: "failed", actor_email: owner.email });
    });
  });

  describe("workspace security settings", () => {
    it("only owners and admins read the summary", async () => {
      const { data: mine } = await owner.client.rpc("workspace_security_summary", {
        p_workspace_id: workspaceId,
      });
      expect(mine).toMatchObject({
        require_mfa: false,
        session_days: 30,
        without_mfa: 2,
      });
      const { data: theirs } = await member.client.rpc("workspace_security_summary", {
        p_workspace_id: workspaceId,
      });
      expect(theirs).toBeNull();
    });

    it("members can't change the settings themselves", async () => {
      await owner.client
        .from("workspaces")
        .update({ require_mfa: true, session_days: 1, invite_domains: ["evil.example"] })
        .eq("id", workspaceId);
      const { data } = await admin
        .from("workspaces")
        .select("require_mfa, session_days, invite_domains")
        .eq("id", workspaceId)
        .single();
      expect(data).toEqual({ require_mfa: false, session_days: 30, invite_domains: [] });
    });

    it("2FA required: members without it are sent to set it up", async () => {
      const check = () =>
        member.client.rpc("workspace_session_check", { p_workspace_id: workspaceId });
      expect((await check()).data).toBe("ok");
      await admin.from("workspaces").update({ require_mfa: true }).eq("id", workspaceId);
      expect((await check()).data).toBe("mfa_required");
      expect(
        (
          await staffOwner.client.rpc("workspace_session_check", {
            p_workspace_id: workspaceId,
          })
        ).data,
      ).toBe("ok");
      await admin.from("workspaces").update({ require_mfa: false }).eq("id", workspaceId);
    });

    it("sign out everyone ends every member's sessions", async () => {
      const fresh = createClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        anonKey,
        {
          auth: { persistSession: false },
        },
      ) as SupabaseClient<Database>;
      const password = `Pw-${crypto.randomUUID()}`;
      await admin.auth.admin.updateUserById(member.id, { password });
      await fresh.auth.signInWithPassword({ email: member.email, password });
      expect(
        (await fresh.rpc("workspace_session_check", { p_workspace_id: workspaceId }))
          .data,
      ).toBe("ok");
      const { data: ended, error } = await admin.rpc("end_workspace_sessions", {
        p_workspace_id: workspaceId,
      });
      expect(error).toBeNull();
      expect(ended).toBeGreaterThan(0);
      expect(
        (await fresh.rpc("workspace_session_check", { p_workspace_id: workspaceId }))
          .data,
      ).toBe("session_ended");
      // Its refresh token is gone too.
      const { error: refreshError } = await fresh.auth.refreshSession();
      expect(refreshError).not.toBeNull();
      const { error: memberError } = await member.client.rpc("end_workspace_sessions", {
        p_workspace_id: workspaceId,
      });
      expect(memberError).not.toBeNull();
    });

    it("a session older than the workspace's session length has ended", async () => {
      const fresh = createClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        anonKey,
        {
          auth: { persistSession: false },
        },
      );
      const password = `Pw-${crypto.randomUUID()}`;
      await admin.auth.admin.updateUserById(owner.id, { password });
      const { data } = await fresh.auth.signInWithPassword({
        email: owner.email,
        password,
      });
      await admin
        .from("workspaces")
        .update({ session_days: 1, sessions_revoked_at: null })
        .eq("id", workspaceId);
      const sessionId = JSON.parse(
        Buffer.from(data.session!.access_token.split(".")[1], "base64url").toString(),
      ).session_id as string;
      sql(
        `update auth.sessions set created_at = now() - interval '2 days' where id = '${sessionId}'`,
      );
      expect(
        (await fresh.rpc("workspace_session_check", { p_workspace_id: workspaceId }))
          .data,
      ).toBe("session_ended");
      await admin.from("workspaces").update({ session_days: 30 }).eq("id", workspaceId);
      expect(
        (await fresh.rpc("workspace_session_check", { p_workspace_id: workspaceId }))
          .data,
      ).toBe("ok");
    });

    it("refuses an invite domain that isn't one", async () => {
      const { error } = await admin
        .from("workspaces")
        .update({ invite_domains: ["acme.com", "not a domain"] })
        .eq("id", workspaceId);
      expect(error).not.toBeNull();
      const { error: ok } = await admin
        .from("workspaces")
        .update({ invite_domains: ["acme.com", "acme.co.uk"] })
        .eq("id", workspaceId);
      expect(ok).toBeNull();
    });
  });

  describe("staff access", () => {
    it("support without response access can't open responses", async () => {
      const result = await call(plainSupport, "admin_open_responses", {
        p_workspace_id: workspaceId,
        p_reason: "Ticket 1: checking",
      });
      expect(result.ok).toBe(false);
    });

    it("responses need a reason first, and the customer sees it", async () => {
      const before = await call(supportReader, "admin_customer_responses", {
        p_workspace_id: workspaceId,
      });
      expect(before).toMatchObject({ ok: false, code: "reason_needed" });
      const noReason = await call(supportReader, "admin_open_responses", {
        p_workspace_id: workspaceId,
        p_reason: " ",
      });
      expect(noReason).toMatchObject({ ok: false, code: "reason_needed" });
      const opened = await call(supportReader, "admin_open_responses", {
        p_workspace_id: workspaceId,
        p_reason: "Ticket 4821: answers missing from Sheets",
      });
      expect(opened.ok).toBe(true);
      const forms = await call(supportReader, "admin_customer_responses", {
        p_workspace_id: workspaceId,
      });
      expect(forms.ok).toBe(true);
      expect((forms.forms as { id: string }[]).map((f) => f.id)).toContain(formId);
      const one = await call(supportReader, "admin_customer_responses", {
        p_workspace_id: workspaceId,
        p_form_id: formId,
      });
      expect(one).toMatchObject({ ok: true, responses: [] });

      const { data: seen } = await owner.client
        .from("audit_logs")
        .select("action, actor_type, actor_email, reason")
        .eq("workspace_id", workspaceId)
        .eq("action", "staff.responses_viewed");
      expect(seen).toEqual([
        {
          action: "staff.responses_viewed",
          actor_type: "staff",
          actor_email: "Haikuform support",
          reason: "Ticket 4821: answers missing from Sheets",
        },
      ]);
    });

    it("opening a customer's profile shows in their log once an hour", async () => {
      await call(plainSupport, "admin_customer_profile", { p_workspace_id: workspaceId });
      await call(plainSupport, "admin_customer_profile", { p_workspace_id: workspaceId });
      const { count } = await admin
        .from("audit_logs")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("action", "staff.workspace_viewed");
      expect(count).toBe(1);
    });
  });
});
