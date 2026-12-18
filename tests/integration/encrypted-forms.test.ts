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
  encryptionConflict,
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
import { checkEncryptedSubmission, encryptedBranchers } from "@/domains/encryption/rules";
import { NextRequest } from "next/server";
import { POST as completeRoute } from "@/app/api/responses/[id]/complete/route";
import { WRITE_SECRET_COOKIE, writeSecretFor } from "@/domains/responses/write-secret";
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
        branchers: encryptedBranchers(intake, enc.encryptedIds),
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
          branchers: [],
          calculations: [],
        },
      },
    );
    expect(done).toMatchObject({ ok: false, code: "missing_required" });

    // Through the submit route itself: 422, and nothing completed.
    const res = await completeRoute(
      new NextRequest(`http://localhost/api/responses/${responseId}/complete`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `${WRITE_SECRET_COOKIE}=${writeSecretFor(responseId)}`,
        },
        body: JSON.stringify({
          clientRevision: 0,
          lastQuestionId: "q_meds",
          answers: { q_name: "Arjun", q_history: "Diabetes" },
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
      { params: Promise.resolve({ id: responseId }) },
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      error: { code: "must_be_encrypted", message: "This answer must be encrypted." },
      question_id: "q_history",
    });
    const { data: still } = await admin
      .from("responses")
      .select("status")
      .eq("id", responseId)
      .single();
    expect(still?.status).not.toBe("completed");
  }, 30_000);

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
    expect(
      (await share(admin, { formId, workspaceId, actorId: users.asha, grants })).added,
    ).toBe(grants.length);
    expect((await readAs("ravi", first)).answers.q_history).toBe(
      "Asthma since childhood, mild.",
    );
    // A copy Ravi holds is never replaced, even by a reader's bad wrap.
    const stranger = await createFormKey();
    const bad = await Promise.all(
      grants.map(async (g) => ({
        ...g,
        ...(await wrapFormKey(stranger.privateJwk, keys.ravi!.stored.publicKey)),
      })),
    );
    expect(
      (await share(admin, { formId, workspaceId, actorId: users.asha, grants: bad }))
        .added,
    ).toBe(0);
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

  it("other settings and publishing can't quietly stop encrypting a question", async () => {
    expect(
      await encryptionConflict(admin, formId, {
        context: { duplicateQuestionId: "q_history" },
      }),
    ).toMatch(/“Medical history” is encrypted on this form/);
    expect(
      await encryptionConflict(admin, formId, {
        context: { confirmationRecipientId: "q_meds" },
      }),
    ).toMatch(/Current medications/);
    expect(
      await encryptionConflict(admin, formId, {
        context: { duplicateQuestionId: "q_name" },
      }),
    ).toBeNull();
    // A draft that hides Medical history isn't published.
    const hidden = {
      ...intake,
      questions: intake.questions.map((q) =>
        q.id === "q_history" ? { ...q, hiddenFromRespondents: true } : q,
      ),
    };
    const setDraft = async (schema: unknown) => {
      const { error } = await admin
        .from("form_versions")
        .update({ schema: schema as Json })
        .eq("form_id", formId)
        .eq("status", "draft");
      if (error) throw error;
    };
    await setDraft(hidden);
    try {
      expect(await encryptionConflict(admin, formId, { publish: true })).toMatch(
        /this version can't encrypt it: Hidden fields/,
      );
    } finally {
      await setDraft(intake);
    }
    expect(await encryptionConflict(admin, formId, { publish: true })).toBeNull();
  });

  it("exports every response and answer past the first 1,000", async () => {
    const { data: big } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "Big export",
        slug: `big-${runId}`,
        created_by: users.asha,
      })
      .select("id")
      .single();
    const { error: pubError } = await admin.rpc("publish_form_version", {
      target_form_id: big!.id,
      compiled_schema: intake as unknown as Json,
    });
    if (pubError) throw pubError;
    const { data: version } = await admin
      .from("form_versions")
      .select("id")
      .eq("form_id", big!.id)
      .eq("status", "published")
      .single();
    const total = 1_005;
    const ids = Array.from({ length: total }, () => crypto.randomUUID());
    const at = Date.parse("2026-12-01T00:00:00Z");
    for (let i = 0; i < total; i += 500) {
      const { error } = await admin.from("responses").insert(
        ids.slice(i, i + 500).map((id, j) => ({
          id,
          form_id: big!.id,
          form_version_id: version!.id,
          status: "completed" as const,
          completed_at: new Date(at + (i + j) * 1000).toISOString(),
        })),
      );
      if (error) throw error;
      const answerRows = ids.slice(i, i + 500).flatMap((id) => [
        { response_id: id, question_id: "q_name", value: `Name ${id}` },
        { response_id: id, question_id: "q_meds", value: "None" },
      ]);
      const { error: answersError } = await admin.from("answers").insert(answerRows);
      if (answersError) throw answersError;
    }
    const exported = await exportRows(admin, big!.id);
    expect(exported.rows).toHaveLength(total);
    expect(exported.truncated).toBe(false);
    expect(new Set(exported.rows.map((r) => r.id)).size).toBe(total);
    expect(
      exported.rows.every(
        (r) => r.answers.q_name === `Name ${r.id}` && r.answers.q_meds === "None",
      ),
    ).toBe(true);
  }, 120_000);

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
