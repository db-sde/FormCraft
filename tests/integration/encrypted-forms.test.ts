import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import { issueEditLink } from "@/domains/responses/edits";
import { loadResponseContext } from "@/domains/responses/context";
import { buildResponseRowForSheet } from "@/domains/sheets/row";
import { keyring } from "@/domains/encryption/server";
import {
  EncryptionError,
  exportRows,
  remove,
  rotate,
  saveOwnKey,
  saveSettings,
  share,
  turnOn,
} from "@/domains/encryption/manage";
import {
  partialSaveEncryptedIds,
  runtimeEncryption,
  submitEncryption,
} from "@/domains/encryption/state";
import {
  checkEncryptedSubmission,
  logicReadsEncrypted,
} from "@/domains/encryption/rules";
import {
  createFormKey,
  createMemberKey,
  decryptAnswers,
  sealSubmission,
  unlockMemberKey,
  unwrapFormKey,
  unwrapFormKeyJwk,
  wrapFormKey,
  type Envelope,
  type NewMemberKey,
} from "@/domains/encryption/crypto";

vi.mock("server-only", () => ({}));

/**
 * Encrypted forms (P3 spec 38) against the real database (migration
 * 161): keys and grants, turning it on, a submission that stores only
 * ciphertext, sharing with a teammate, removing them and rotating,
 * the last reader, recovery, what Sheets and senders get, and members
 * leaving. Keys use the real 600,000 PBKDF2 rounds (the server refuses
 * fewer), so there are only three.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let workspaceId: string;
let formId: string;
const users: Record<"asha" | "ravi" | "neha", string> = { asha: "", ravi: "", neha: "" };
const keys: Partial<Record<"asha" | "ravi", NewMemberKey>> = {};
const PASS = {
  asha: "asha kulkarni clinic passphrase",
  ravi: "ravi menon long passphrase",
};

const intake = {
  schemaVersion: 1,
  meta: { title: "Patient intake" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Full name",
      required: true,
      settings: {},
    },
    {
      id: "q_history",
      type: "long_text",
      order: 1,
      label: "Medical history",
      required: true,
      settings: {},
    },
    {
      id: "q_meds",
      type: "short_text",
      order: 2,
      label: "Current medications",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

async function newUser(name: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email: `${name.toLowerCase().replace(/\s+/g, ".")}-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  return data.user.id;
}

async function unlockFor(who: "asha" | "ravi") {
  const ring = await keyring(admin, workspaceId, users[who], formId);
  const member = await unlockMemberKey(ring.memberKey!, PASS[who]);
  return { ring, member };
}

/** A respondent's submission, sealed as the form page would. */
async function submit(answers: Record<string, unknown>) {
  const runtime = await runtimeEncryption(admin, formId, intake);
  expect(runtime).not.toBeNull();
  const sealed = await sealSubmission(runtime!, answers, new Map());
  const { responseId } = await startResponse(admin, formId);
  const enc = await submitEncryption(admin, formId, intake);
  const check = checkEncryptedSubmission({
    encryptedIds: enc.encryptedIds,
    answers: sealed.plain,
    submitted: sealed.encryption,
    key: enc.key,
  });
  expect(check.ok).toBe(true);
  if (!check.ok) throw new Error("refused");
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_meds",
    sealed.plain as never,
    crypto.randomUUID(),
    {
      encryption: {
        ids: enc.encryptedIds,
        answered: check.answered,
        envelope: sealed.encryption?.envelope ?? null,
        lenient: logicReadsEncrypted(intake, enc.encryptedIds),
        calculations: [],
      },
    },
  );
  expect(done).toMatchObject({ ok: true });
  return responseId;
}

async function envelopeOf(responseId: string): Promise<Envelope> {
  const { data } = await admin
    .from("responses")
    .select("encrypted_payload")
    .eq("id", responseId)
    .single();
  return data!.encrypted_payload as unknown as Envelope;
}

async function readAs(who: "asha" | "ravi", responseId: string) {
  const { ring, member } = await unlockFor(who);
  const envelope = await envelopeOf(responseId);
  const grant = ring.grants.find((g) => g.version === envelope.kid);
  if (!grant) throw new Error("no grant for this version");
  return decryptAnswers(envelope, await unwrapFormKey(grant, member));
}

beforeAll(async () => {
  users.asha = await newUser("Asha Kulkarni");
  users.ravi = await newUser("Ravi Menon");
  users.neha = await newUser("Neha Joshi");
  const { data: ws, error } = await admin
    .from("workspaces")
    .insert({
      name: "Sunrise Clinic",
      slug: `sunrise-${runId}`,
      owner_id: users.asha,
      plan_id: "business",
    })
    .select("id")
    .single();
  if (error) throw error;
  workspaceId = ws.id;
  await admin.from("workspace_members").upsert([
    { workspace_id: workspaceId, user_id: users.asha, role: "owner", permissions: {} },
    { workspace_id: workspaceId, user_id: users.ravi, role: "editor", permissions: {} },
    { workspace_id: workspaceId, user_id: users.neha, role: "viewer", permissions: {} },
  ]);
  const { data: form, error: formError } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Patient intake",
      slug: `intake-${runId}`,
      created_by: users.asha,
    })
    .select("id")
    .single();
  if (formError) throw formError;
  formId = form.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: intake as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: intake as unknown as Json,
  });
  if (pubError) throw pubError;
  keys.asha = await createMemberKey(PASS.asha);
  keys.ravi = await createMemberKey(PASS.ravi);
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  for (const id of Object.values(users)) if (id) await admin.auth.admin.deleteUser(id);
});

describe("encrypted forms", () => {
  let first: string;

  it("saves personal keys, checking the fingerprint", async () => {
    await expect(
      saveOwnKey(admin, {
        workspaceId,
        memberId: users.asha,
        key: { ...keys.asha!.stored, fingerprint: "0000 0000 0000 0000" },
        mode: "setup",
      }),
    ).rejects.toBeInstanceOf(EncryptionError);
    // Fewer than 600,000 rounds is refused.
    await expect(
      saveOwnKey(admin, {
        workspaceId,
        memberId: users.asha,
        key: { ...keys.asha!.stored, iterations: 1000 },
        mode: "setup",
      }),
    ).rejects.toBeInstanceOf(EncryptionError);
    for (const who of ["asha", "ravi"] as const) {
      const saved = await saveOwnKey(admin, {
        workspaceId,
        memberId: users[who],
        key: keys[who]!.stored,
        mode: "setup",
      });
      expect(saved.fingerprint).toBe(keys[who]!.stored.fingerprint);
    }
    await expect(
      saveOwnKey(admin, {
        workspaceId,
        memberId: users.asha,
        key: keys.asha!.stored,
        mode: "setup",
      }),
    ).rejects.toThrow(/already have a key/);
  }, 30_000);

  it("turns on for Medical history, shared with the person turning it on", async () => {
    const form = await createFormKey();
    const settings = {
      enabled: true,
      scope: "chosen",
      questionIds: ["q_history"],
      relockMinutes: 30,
      acknowledged: true,
    };
    // "I understand" is needed.
    await expect(
      turnOn(admin, {
        formId,
        actorId: users.asha,
        settings: { ...settings, acknowledged: false },
        key: { publicKey: form.publicKey, fingerprint: form.fingerprint },
        grant: {
          memberId: users.asha,
          ...(await wrapFormKey(form.privateJwk, keys.asha!.stored.publicKey)),
        },
      }),
    ).rejects.toThrow(/I understand/);
    const made = await turnOn(admin, {
      formId,
      actorId: users.asha,
      settings,
      key: { publicKey: form.publicKey, fingerprint: form.fingerprint },
      grant: {
        memberId: users.asha,
        ...(await wrapFormKey(form.privateJwk, keys.asha!.stored.publicKey)),
      },
    });
    expect(made.version).toBe(1);
    expect(
      await partialSaveEncryptedIds(
        admin,
        (await startResponse(admin, formId)).responseId,
      ),
    ).toEqual(["q_history"]);
  }, 30_000);

  it("stores only ciphertext for the encrypted question", async () => {
    first = await submit({
      q_name: "Meera Iyer",
      q_history: "Asthma since childhood, mild.",
      q_meds: "Salbutamol",
    });
    const { data: answers } = await admin
      .from("answers")
      .select("question_id, value")
      .eq("response_id", first);
    expect(answers?.map((a) => a.question_id).sort()).toEqual(["q_meds", "q_name"]);
    const { data: row } = await admin
      .from("responses")
      .select("encrypted_question_ids, encrypted_payload")
      .eq("id", first)
      .single();
    expect(row?.encrypted_question_ids).toEqual(["q_history"]);
    expect(JSON.stringify(row)).not.toContain("Asthma");
    expect((await readAs("asha", first)).answers.q_history).toBe(
      "Asthma since childhood, mild.",
    );
    // A completed response's ciphertext never changes.
    const { error } = await admin
      .from("responses")
      .update({ encrypted_payload: null })
      .eq("id", first);
    expect(error?.message).toMatch(/encrypted_payload_frozen/);
  }, 30_000);

  it("refuses a plain value for an encrypted question", async () => {
    const enc = await submitEncryption(admin, formId, intake);
    expect(
      checkEncryptedSubmission({
        encryptedIds: enc.encryptedIds,
        answers: { q_name: "Arjun", q_history: "Diabetes" },
        submitted: null,
        key: enc.key,
      }),
    ).toMatchObject({
      ok: false,
      status: 422,
      message: "This answer must be encrypted.",
    });
    // A required encrypted question with no ciphertext is missing.
    const { responseId } = await startResponse(admin, formId);
    const done = await completeResponse(
      admin,
      responseId,
      0,
      "q_meds",
      { q_name: "Arjun" } as never,
      crypto.randomUUID(),
      {
        encryption: {
          ids: enc.encryptedIds,
          answered: [],
          envelope: null,
          lenient: false,
          calculations: [],
        },
      },
    );
    expect(done).toMatchObject({ ok: false, code: "missing_required" });
  });

  it("Sheets, senders and exports get Encrypted, never the answer", async () => {
    const row = await buildResponseRowForSheet(
      admin,
      formId,
      first,
      { q_name: "Meera Iyer", q_history: { __encrypted: true } } as never,
      "end",
    );
    const at = row.header.indexOf("Medical history");
    expect(row.values[at]).toBe("Encrypted");
    expect(row.values[row.header.indexOf("Full name")]).toBe("Meera Iyer");
    const ctx = await loadResponseContext(admin, first);
    expect(ctx?.encryptedIds).toEqual(["q_history"]);
    expect(ctx?.answers.q_history).toEqual({ __encrypted: true });
    const exported = await exportRows(admin, formId);
    expect(exported.rows[0]?.answers.q_history).toBeUndefined();
    expect(exported.rows[0]?.envelope).toBeTruthy();
    // No editing after sending on an encrypted form.
    expect(await issueEditLink(admin, first, { force: true })).toBeNull();
  });

  it("Ravi, given access by Asha, can read", async () => {
    // Only a reader may share.
    await expect(
      share(admin, { formId, workspaceId, actorId: users.ravi, grants: [] }),
    ).rejects.toThrow(/Only people who can read/);
    const { ring, member } = await unlockFor("asha");
    const grants = await Promise.all(
      ring.grants.map(async (g) => ({
        formKeyId: g.formKeyId,
        memberId: users.ravi,
        ...(await wrapFormKey(
          await unwrapFormKeyJwk(g, member),
          keys.ravi!.stored.publicKey,
        )),
      })),
    );
    // Neha has no key: nothing can be wrapped for her.
    await expect(
      share(admin, {
        formId,
        workspaceId,
        actorId: users.asha,
        grants: grants.map((g) => ({ ...g, memberId: users.neha })),
      }),
    ).rejects.toThrow(/hasn't set up their key/);
    await share(admin, { formId, workspaceId, actorId: users.asha, grants });
    expect((await readAs("ravi", first)).answers.q_history).toBe(
      "Asthma since childhood, mild.",
    );
  }, 30_000);

  it("after removal and a rotation, new responses can't be read with Ravi's key", async () => {
    await remove(admin, {
      formId,
      actorId: users.asha,
      memberId: users.ravi,
      isAdmin: false,
    });
    expect((await keyring(admin, workspaceId, users.ravi, formId)).grants).toEqual([]);
    // Rotation must include exactly who's still on the list.
    const next = await createFormKey();
    await expect(
      rotate(admin, {
        formId,
        actorId: users.asha,
        key: { publicKey: next.publicKey, fingerprint: next.fingerprint },
        grants: [
          {
            memberId: users.asha,
            ...(await wrapFormKey(next.privateJwk, keys.asha!.stored.publicKey)),
          },
          {
            memberId: users.ravi,
            ...(await wrapFormKey(next.privateJwk, keys.ravi!.stored.publicKey)),
          },
        ],
      }),
    ).rejects.toThrow(/list changed/);
    const rotated = await rotate(admin, {
      formId,
      actorId: users.asha,
      key: { publicKey: next.publicKey, fingerprint: next.fingerprint },
      grants: [
        {
          memberId: users.asha,
          ...(await wrapFormKey(next.privateJwk, keys.asha!.stored.publicKey)),
        },
      ],
    });
    expect(rotated.version).toBe(2);
    const later = await submit({ q_name: "Arjun Rao", q_history: "Penicillin allergy" });
    expect((await envelopeOf(later)).kid).toBe(2);
    expect((await readAs("asha", later)).answers.q_history).toBe("Penicillin allergy");
    await expect(readAs("ravi", later)).rejects.toThrow(/no grant/);
    // Old responses keep their key version.
    expect((await readAs("asha", first)).answers.q_history).toBe(
      "Asthma since childhood, mild.",
    );
  }, 30_000);

  it("the last person with access can't be removed", async () => {
    await expect(
      remove(admin, { formId, actorId: users.asha, memberId: users.asha, isAdmin: true }),
    ).rejects.toThrow("At least one person must be able to read this form's answers.");
  });

  it("only a reader changes the settings", async () => {
    await expect(
      saveSettings(admin, {
        formId,
        actorId: users.ravi,
        settings: { enabled: false, acknowledged: true },
      }),
    ).rejects.toThrow(/Only people who can read/);
    const saved = await saveSettings(admin, {
      formId,
      actorId: users.asha,
      settings: {
        enabled: true,
        scope: "chosen",
        questionIds: ["q_history", "q_meds"],
        relockMinutes: 15,
        acknowledged: true,
      },
    });
    expect(saved.settings.questionIds).toEqual(["q_history", "q_meds"]);
  });

  it("a recovery restore keeps the same key; a different key is refused", async () => {
    await expect(
      saveOwnKey(admin, {
        workspaceId,
        memberId: users.asha,
        key: keys.ravi!.stored,
        mode: "rewrap",
      }),
    ).rejects.toThrow(/different key/);
    const saved = await saveOwnKey(admin, {
      workspaceId,
      memberId: users.asha,
      key: keys.asha!.stored,
      mode: "rewrap",
    });
    expect(saved.fingerprint).toBe(keys.asha!.stored.fingerprint);
  });

  it("leaving the workspace ends encryption access there", async () => {
    await admin
      .from("workspace_members")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("user_id", users.ravi);
    const { count } = await admin
      .from("member_keys")
      .select("member_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("member_id", users.ravi);
    expect(count).toBe(0);
  });
});
