import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  acceptInvitationById,
  createInvitation,
  declineInvitationById,
  invitationReplaced,
  invitationsWaitingFor,
  previewInvitation,
  renewInvitation,
  TeamError,
} from "@/domains/workspaces";
import {
  findHandover,
  handoverReplaced,
  handoversWaitingFor,
  renewHandover,
} from "@/domains/agencies";
import { myPermissions } from "@/domains/workspaces/permissions";

/**
 * Bug list group 3 (migration 165) against the real database: an Agency
 * trial has 10 client slots (HF-20); invitations and handovers get new
 * links, say when an old one was replaced, and can be answered from the
 * app (HF-23); a handover without "keep the team" removes every agency
 * person, however they were added (D-4); a member's own permissions
 * (HF-25).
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

async function person(name: string): Promise<Person> {
  const email = `${name}-${runId}@agency-fix.example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  const p = { id: data.user!.id, email, client };
  people.push(p);
  return p;
}

async function ownWorkspace(p: Person, name: string): Promise<string> {
  const { data, error } = await p.client.rpc("create_workspace_with_owner", {
    workspace_name: name,
    workspace_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`,
  });
  if (error) throw error;
  workspaces.push(data.id);
  return data.id;
}

describeLocal("agency fixes (bug list group 3, migration 165)", () => {
  let owner: Person;
  let teammate: Person;
  let invitee: Person;
  let newOwner: Person;
  let home = "";
  let agencyId = "";

  beforeAll(async () => {
    owner = await person("fix-owner");
    teammate = await person("fix-teammate");
    invitee = await person("fix-invitee");
    newOwner = await person("fix-new-owner");
    home = await ownWorkspace(owner, "Fix Agency");
    await admin
      .from("workspace_members")
      .insert({ workspace_id: home, user_id: teammate.id, role: "editor" });
    // An Agency trial: on the plan, nothing paid yet.
    sql(`select set_config('formcraft.admin_apply', 'on', false);
         update public.workspaces
            set plan_id = 'agency', trial_ends_at = now() + interval '14 days'
          where id = '${home}';`);
    agencyId = sql(`select id from public.agencies where home_workspace_id = '${home}'`);
  });

  afterAll(async () => {
    for (const id of workspaces.reverse()) {
      sql(`delete from public.workspaces where id = '${id}'`);
    }
    sql(`delete from public.agencies where home_workspace_id = '${home}'`);
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  it("gives an Agency trial its 10 client workspaces (HF-20)", async () => {
    expect(agencyId).toMatch(/^[0-9a-f-]{36}$/);
    const { data } = await admin.rpc("agency_slots", { p_agency_id: agencyId });
    expect(data?.[0]).toMatchObject({ used: 0, allowed: 10 });
  });

  it("makes a new invite link, says the old one was replaced, and lets the invitee answer in the app (HF-23)", async () => {
    const first = await createInvitation(admin, {
      workspaceId: home,
      email: invitee.email,
      role: "viewer",
      invitedBy: owner.id,
    });
    const oldToken = first.path.split("/").pop()!;
    expect(await previewInvitation(admin, oldToken)).not.toBeNull();
    const { data: row } = await admin
      .from("workspace_invitations")
      .select("id")
      .eq("workspace_id", home)
      .eq("email", invitee.email)
      .single();

    const renewed = await renewInvitation(admin, home, row!.id);
    const newToken = renewed.path.split("/").pop()!;
    expect(newToken).not.toBe(oldToken);
    expect(await previewInvitation(admin, oldToken)).toBeNull();
    expect(await invitationReplaced(admin, oldToken)).toBe(true);
    expect(await previewInvitation(admin, newToken)).toMatchObject({ role: "viewer" });

    // On their dashboard, by the address they signed in with.
    const waiting = await invitationsWaitingFor(admin, invitee.email.toUpperCase());
    expect(waiting).toEqual([
      expect.objectContaining({
        id: row!.id,
        workspaceName: "Fix Agency",
        role: "viewer",
      }),
    ]);
    expect(await invitationsWaitingFor(admin, newOwner.email)).toEqual([]);
    // Someone else can't take it by its id.
    await expect(
      acceptInvitationById(admin, row!.id, { id: newOwner.id, email: newOwner.email }),
    ).rejects.toThrow(TeamError);
    expect(
      await acceptInvitationById(admin, row!.id, {
        id: invitee.id,
        email: invitee.email,
      }),
    ).toBe(home);
    expect(await invitationsWaitingFor(admin, invitee.email)).toEqual([]);
  });

  it("lets an invitee decline, and only their own (HF-23)", async () => {
    await createInvitation(admin, {
      workspaceId: home,
      email: newOwner.email,
      role: "editor",
      invitedBy: owner.id,
    });
    const [waiting] = await invitationsWaitingFor(admin, newOwner.email);
    await expect(declineInvitationById(admin, waiting.id, invitee.email)).rejects.toThrow(
      TeamError,
    );
    await declineInvitationById(admin, waiting.id, newOwner.email);
    expect(await invitationsWaitingFor(admin, newOwner.email)).toEqual([]);
    expect(
      sql(`select declined_at is not null from public.workspace_invitations
            where id = '${waiting.id}'`),
    ).toBe("t");
  });

  it("finds a handover by id only for its address, renews its link, and removes every agency person on accepting (HF-23, D-4)", async () => {
    const { data: client, error } = await admin.rpc("agency_create_client", {
      p_agency_id: agencyId,
      p_actor: owner.id,
      p_name: "Handed Over",
      p_slug: `handed-over-${runId}`,
    });
    expect(error).toBeNull();
    workspaces.push(client!);
    // A teammate added to the client directly, not through the agency.
    sql(`select set_config('haikuform.agency_sync', 'on', false);
         insert into public.workspace_members (workspace_id, user_id, role)
         values ('${client}', '${teammate.id}', 'editor')
         on conflict (workspace_id, user_id) do update set via_agency_id = null, role = 'editor';`);

    const token = "b".repeat(43);
    const { createHash } = await import("node:crypto");
    const { data: h } = await admin
      .from("workspace_handovers")
      .insert({
        workspace_id: client!,
        agency_id: agencyId,
        to_email: newOwner.email,
        token_hash: createHash("sha256").update(token).digest("hex"),
        expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        created_by: owner.id,
      })
      .select("id")
      .single();

    expect(await findHandover(admin, h!.id)).toBeNull();
    expect(await findHandover(admin, h!.id, invitee.email)).toBeNull();
    expect((await findHandover(admin, h!.id, newOwner.email))?.id).toBe(h!.id);
    expect(await handoversWaitingFor(admin, newOwner.email)).toEqual([
      expect.objectContaining({ id: h!.id, workspaceName: "Handed Over" }),
    ]);

    const renewed = await renewHandover(admin, agencyId, client!, 14);
    expect(renewed?.toEmail).toBe(newOwner.email);
    expect(await findHandover(admin, token)).toBeNull();
    expect(await handoverReplaced(admin, token)).toBe(true);
    expect((await findHandover(admin, renewed!.token))?.id).toBe(h!.id);

    // Taken over on Free, without keeping the team.
    await admin
      .from("workspace_handovers")
      .update({ claimed_by: newOwner.id })
      .eq("id", h!.id);
    const { error: acceptError } = await admin.rpc("agency_accept_handover_free", {
      p_handover_id: h!.id,
      p_actor: newOwner.id,
    });
    expect(acceptError).toBeNull();
    const members = sql(
      `select string_agg(user_id::text || ':' || role, ',' order by role)
         from public.workspace_members where workspace_id = '${client}'`,
    );
    expect(members).toBe(`${newOwner.id}:owner`);
  });

  it("works out a member's own permissions (HF-25)", async () => {
    const viewer = await person("fix-viewer");
    await admin.from("workspace_members").insert({
      workspace_id: home,
      user_id: viewer.id,
      role: "viewer",
      permissions: { export_responses: true },
    });
    expect(await myPermissions(admin, { id: home, role: "viewer" }, viewer.id)).toEqual({
      view_responses: true,
      export_responses: true,
      publish: false,
      manage_integrations: false,
      edit_responses: false,
      comment_forms: false,
    });
    expect(
      (await myPermissions(admin, { id: home, role: "editor" }, teammate.id)).publish,
    ).toBe(true);
  });
});
