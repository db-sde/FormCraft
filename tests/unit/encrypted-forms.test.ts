import { describe, expect, it } from "vitest";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  EncryptionSettings,
  KeyInputSchema,
  MUST_BE_ENCRYPTED,
  checkEncryptedSubmission,
  encryptableQuestions,
  encryptedBranchers,
  encryptedQuestionIds,
  encryptionBlockReason,
  encryptionDowngrade,
  withoutEncrypted,
} from "@/domains/encryption/rules";
import { inmailArrival, inmailQuestion } from "@/domains/surveys/inmail";
import { encryptedLabels } from "@/components/encryption/encrypted-fields-notice";
import { passphraseProblem, passphraseStrength } from "@/domains/encryption/passphrase";
import {
  ENCRYPTED_MARKER,
  isEncryptedMarker,
  markEncrypted,
} from "@/domains/encryption/marker";
import {
  answerCells,
  formatAnswerValue,
  previewAnswerValue,
} from "@/domains/responses/format";
import { buildWebhookPayload } from "@/domains/webhooks/payload";
import {
  BadRecoveryFileError,
  WrongPassphraseError,
  changePassphrase,
  createFormKey,
  createMemberKey,
  createRecoveryCode,
  createRecoveryFile,
  decryptAnswers,
  decryptFile,
  encryptFile,
  fingerprintOf,
  isEncryptedFileRef,
  parseRecoveryFile,
  recoveryFileName,
  restoreFromRecoveryFile,
  sealSubmission,
  unlockMemberKey,
  unwrapFormKey,
  unwrapFormKeyJwk,
  wrapFormKey,
} from "@/domains/encryption/crypto";

/**
 * Encrypted forms (P3 spec 38): the pure rules (which questions, what
 * the server accepts, passphrases, what integrations get) and the
 * browser's Web Crypto steps, run here on Node's own Web Crypto.
 * PBKDF2 runs at 1,000 rounds in tests to keep them quick; the server
 * refuses anything under 600,000.
 */

const ROUNDS = 1_000;

const q = (id: string, type: string, extra: Record<string, unknown> = {}): QuestionV1 =>
  ({
    id,
    type,
    order: Number(id.replace(/\D/g, "")) || 0,
    label: id,
    required: false,
    settings: {},
    ...extra,
  }) as unknown as QuestionV1;

const schema = {
  schemaVersion: 1,
  meta: { title: "Patient intake" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    q("q1", "short_text", { label: "Full name" }),
    q("q2", "email", { label: "Email" }),
    q("q3", "long_text", { label: "Medical history", required: true }),
    q("q4", "products", { label: "Consultation fee" }),
    q("q5", "short_text", { label: "Referral code", hiddenFromRespondents: true }),
    q("q6", "file_upload", { label: "Insurance card photo" }),
    q("q7", "statement", { label: "Thanks" }),
  ],
} as unknown as FormSchemaV1;

const on = (extra: Partial<EncryptionSettings> = {}): EncryptionSettings =>
  EncryptionSettings.parse({
    enabled: true,
    scope: "chosen",
    questionIds: ["q3"],
    acknowledged: true,
    ...extra,
  });

describe("which questions can be encrypted", () => {
  it("greys out payments, the messaging email and hidden fields, with the reason", () => {
    const byId = (id: string) => schema.questions.find((x) => x.id === id)!;
    expect(encryptionBlockReason(schema, byId("q4"))).toBe(
      "Stripe and Razorpay need the amount and product.",
    );
    expect(
      encryptionBlockReason(schema, byId("q2"), { confirmationRecipientId: "q2" }),
    ).toMatch(/used to send messages/);
    expect(encryptionBlockReason(schema, byId("q5"))).toMatch(/Hidden fields/);
    expect(encryptionBlockReason(schema, byId("q3"))).toBeNull();
    expect(encryptionBlockReason(schema, byId("q6"))).toBeNull();
  });

  it("lists answerable questions in order, screens left out", () => {
    const rows = encryptableQuestions(schema);
    expect(rows.map((r) => r.id)).toEqual(["q1", "q2", "q3", "q4", "q5", "q6"]);
    expect(rows.find((r) => r.id === "q4")?.reason).toMatch(/Stripe/);
  });

  it("chosen questions, or every one that can be for the whole form", () => {
    expect(encryptedQuestionIds(schema, on())).toEqual(["q3"]);
    // A payment ticked by hand is still never encrypted.
    expect(encryptedQuestionIds(schema, on({ questionIds: ["q3", "q4"] }))).toEqual([
      "q3",
    ]);
    expect(encryptedQuestionIds(schema, on({ scope: "whole" }))).toEqual([
      "q1",
      "q2",
      "q3",
      "q6",
    ]);
    expect(encryptedQuestionIds(schema, on({ enabled: false }))).toEqual([]);
    expect(encryptedQuestionIds(schema, null)).toEqual([]);
  });

  it("relocks only after 5, 15, 30 or 60 minutes", () => {
    expect(on().relockMinutes).toBe(30);
    expect(EncryptionSettings.safeParse({ ...on(), relockMinutes: 20 }).success).toBe(
      false,
    );
  });
});

describe("never quietly back to plain text", () => {
  const ctx = (context = {}) => ({ schema, context });
  const withQ3 = (extra: Record<string, unknown>) =>
    ({
      ...schema,
      questions: schema.questions.map((x) => (x.id === "q3" ? { ...x, ...extra } : x)),
    }) as unknown as FormSchemaV1;

  it("refuses another setting that would use an encrypted question", () => {
    expect(
      encryptionDowngrade(on(), ctx(), ctx({ duplicateQuestionId: "q3" })),
    ).toMatchObject({ questionId: "q3", label: "Medical history" });
    expect(
      encryptionDowngrade(
        on({ questionIds: ["q2", "q3"] }),
        ctx(),
        ctx({ confirmationRecipientId: "q2" }),
      ),
    ).toMatchObject({ questionId: "q2", reason: expect.stringMatching(/send messages/) });
    // A question that isn't encrypted is fine to use.
    expect(encryptionDowngrade(on(), ctx(), ctx({ duplicateQuestionId: "q1" }))).toBe(
      null,
    );
    // Nothing to protect when encryption is off.
    expect(
      encryptionDowngrade(
        on({ enabled: false }),
        ctx(),
        ctx({ duplicateQuestionId: "q3" }),
      ),
    ).toBeNull();
  });

  it("refuses publishing a version that can't encrypt it", () => {
    expect(
      encryptionDowngrade(on(), ctx(), {
        schema: withQ3({ hiddenFromRespondents: true }),
        context: {},
      }),
    ).toMatchObject({ questionId: "q3", reason: expect.stringMatching(/Hidden fields/) });
    // The whole form: every question it encrypted before counts.
    expect(
      encryptionDowngrade(on({ scope: "whole" }), ctx(), ctx({ portalIdentityId: "q2" })),
    ).toMatchObject({ questionId: "q2" });
    // A question deleted from the form isn't a downgrade.
    expect(
      encryptionDowngrade(on(), ctx(), {
        schema: {
          ...schema,
          questions: schema.questions.filter((x) => x.id !== "q3"),
        } as FormSchemaV1,
        context: {},
      }),
    ).toBeNull();
  });

  it("branching is only past the encrypted question the logic reads", () => {
    const branching = {
      ...schema,
      rules: [
        {
          id: "r1",
          on: { event: "question_answered", questionId: "q3" },
          when: {
            type: "compare",
            op: "eq",
            left: { type: "answer", questionId: "q3" },
            right: { type: "literal", value: "yes" },
          },
          then: [{ type: "jump_to_question", questionId: "q6" }],
        },
      ],
    } as unknown as FormSchemaV1;
    expect(encryptedBranchers(branching, ["q1", "q3"])).toEqual(["q3"]);
    expect(encryptedBranchers(schema, ["q1", "q3"])).toEqual([]);
  });

  it("an encrypted first question is answered on the form, not in the email", () => {
    const survey = {
      ...schema,
      questions: [
        q("q1", "rating", { label: "How was your visit?", settings: { scale: 5 } }),
      ],
    } as unknown as FormSchemaV1;
    expect("reason" in inmailQuestion(survey)).toBe(false);
    expect(inmailQuestion(survey, ["q1"])).toEqual({
      reason: expect.stringMatching(/encrypted/),
    });
    expect(inmailArrival(survey, "2", ["q1"])).toEqual({
      questionId: "q1",
      invalid: true,
    });
  });

  it("templates name the fields left blank", () => {
    expect(encryptedLabels(schema, on())).toEqual(["Medical history"]);
    expect(encryptedLabels(schema, on({ enabled: false }))).toEqual([]);
    expect(encryptedLabels(schema, null)).toEqual([]);
  });
});

describe("what the server accepts", () => {
  const envelope = {
    v: 1 as const,
    kid: 2,
    epk: {
      kty: "EC" as const,
      crv: "P-256" as const,
      x: "a".repeat(43),
      y: "b".repeat(43),
    },
    iv: "AAAAAAAAAAAAAAAA",
    ct: "Q".repeat(40),
  };

  it("refuses a plain value for an encrypted question (422)", () => {
    const check = checkEncryptedSubmission({
      encryptedIds: ["q3"],
      answers: { q1: "Meera", q3: "Asthma" },
      submitted: null,
      key: { version: 2 },
    });
    expect(check).toMatchObject({
      ok: false,
      status: 422,
      message: MUST_BE_ENCRYPTED,
      questionId: "q3",
    });
  });

  it("takes the active key, and the one before it for 10 minutes after a rotation", () => {
    const now = Date.parse("2026-12-18T10:00:00Z");
    const base = {
      encryptedIds: ["q3"],
      answers: { q1: "Meera" },
      now,
    };
    expect(
      checkEncryptedSubmission({
        ...base,
        submitted: { envelope, answered: ["q3"] },
        key: { version: 2 },
      }),
    ).toEqual({ ok: true, answered: ["q3"] });
    const old = { envelope: { ...envelope, kid: 1 }, answered: ["q3"] };
    expect(
      checkEncryptedSubmission({
        ...base,
        submitted: old,
        key: { version: 2, previous: { version: 1, retiredAt: "2026-12-18T09:55:00Z" } },
      }).ok,
    ).toBe(true);
    expect(
      checkEncryptedSubmission({
        ...base,
        submitted: old,
        key: { version: 2, previous: { version: 1, retiredAt: "2026-12-18T09:45:00Z" } },
      }),
    ).toMatchObject({ ok: false, status: 409 });
  });

  it("refuses an envelope claiming a question that isn't encrypted", () => {
    expect(
      checkEncryptedSubmission({
        encryptedIds: ["q3"],
        answers: {},
        submitted: { envelope, answered: ["q1"] },
        key: { version: 2 },
      }),
    ).toMatchObject({ ok: false, status: 422, questionId: "q1" });
  });

  it("an envelope for a form that stopped encrypting asks for a reload", () => {
    expect(
      checkEncryptedSubmission({
        encryptedIds: [],
        answers: {},
        submitted: { envelope, answered: ["q3"] },
        key: null,
      }),
    ).toMatchObject({ ok: false, status: 409 });
  });

  it("partial saves never keep an encrypted answer", () => {
    expect(withoutEncrypted({ q1: "Meera", q3: "Asthma" }, ["q3"])).toEqual({
      q1: "Meera",
    });
  });

  it("checks the shape of a personal key", () => {
    expect(KeyInputSchema.safeParse({ publicKey: {} }).success).toBe(false);
  });
});

describe("passphrases", () => {
  it("needs 12 characters, the same twice, and the tick", () => {
    expect(passphraseProblem("short")).toMatch(/12 characters/);
    expect(passphraseProblem("river candle orange", { confirm: "x" })).toMatch(/match/);
    expect(
      passphraseProblem("river candle orange", {
        confirm: "river candle orange",
        notAccountPassword: false,
      }),
    ).toMatch(/not my Haikuform password/);
    expect(
      passphraseProblem("river candle orange", {
        confirm: "river candle orange",
        notAccountPassword: true,
      }),
    ).toBeNull();
  });

  it("four ordinary words are strong; one repeated letter isn't", () => {
    expect(passphraseStrength("river candle orange window").score).toBe(4);
    expect(passphraseStrength("aaaaaaaaaaaaaa").score).toBeLessThan(2);
  });
});

describe("what integrations get", () => {
  const medical = schema.questions.find((x) => x.id === "q3")!;
  const answers = markEncrypted({ q1: "Meera Iyer" } as Record<string, unknown>, ["q3"]);

  it("Sheets and CSV cells say Encrypted; the rest are real", () => {
    expect(isEncryptedMarker(answers.q3)).toBe(true);
    expect(answerCells(medical, medical, answers.q3)).toEqual(["Encrypted"]);
    expect(formatAnswerValue(medical, answers.q3)).toBe("Encrypted");
    expect(previewAnswerValue(medical, answers.q3)).toBe("Encrypted");
    const name = schema.questions[0]!;
    expect(answerCells(name, name, answers.q1)).toEqual(["Meera Iyer"]);
  });

  it("webhooks get { encrypted: true } and the envelope", () => {
    const payload = buildWebhookPayload({
      eventId: "e1",
      formId: "f1",
      responseId: "r1",
      submittedAt: "2026-12-18T10:00:00Z",
      endingId: null,
      answers: answers as never,
      encryptedPayload: { v: 1, kid: 1, ct: "..." },
    });
    expect(payload.answers.q3).toEqual({ encrypted: true });
    expect(payload.answers.q1).toBe("Meera Iyer");
    expect(payload.encrypted_payload).toEqual({ v: 1, kid: 1, ct: "..." });
    expect(JSON.stringify(payload)).not.toContain("__encrypted");
  });

  it("the marker is the same object everywhere and holds nothing", () => {
    expect(Object.keys(ENCRYPTED_MARKER)).toEqual(["__encrypted"]);
  });
});

describe("keys in the browser (Web Crypto)", () => {
  it("fingerprints are 16 hex characters in groups of 4", async () => {
    const key = await createFormKey();
    expect(key.fingerprint).toMatch(/^[0-9A-F]{4}( [0-9A-F]{4}){3}$/);
    expect(await fingerprintOf(key.publicKey)).toBe(key.fingerprint);
  });

  it("a wrong passphrase doesn't unlock the key", async () => {
    const { stored } = await createMemberKey("river candle orange window", ROUNDS);
    await expect(unlockMemberKey(stored, "wrong passphrase!!")).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    await expect(
      unlockMemberKey(stored, "river candle orange window"),
    ).resolves.toBeDefined();
    await expect(unlockMemberKey(stored, "wrong passphrase!!")).rejects.toThrow(
      "That passphrase didn't unlock your key.",
    );
  });

  it("only the reader a form key is wrapped for can read the answers", async () => {
    const asha = await createMemberKey("asha's long passphrase", ROUNDS);
    const ravi = await createMemberKey("ravi's long passphrase", ROUNDS);
    const form = await createFormKey();
    const forAsha = await wrapFormKey(form.privateJwk, asha.stored.publicKey);
    const sealed = await sealSubmission(
      { kid: 1, publicKey: form.publicKey, questionIds: ["q3"] },
      { q1: "Meera Iyer", q3: "Asthma since childhood" },
      new Map(),
    );
    expect(sealed.plain).toEqual({ q1: "Meera Iyer" });
    expect(sealed.encryption?.answered).toEqual(["q3"]);
    expect(JSON.stringify(sealed.encryption)).not.toContain("Asthma");

    const ashaKey = await unlockMemberKey(asha.stored, "asha's long passphrase");
    const opened = await decryptAnswers(
      sealed.encryption!.envelope,
      await unwrapFormKey(forAsha, ashaKey),
    );
    expect(opened.answers).toEqual({ q3: "Asthma since childhood" });

    // Ravi's key can't open Asha's wrapped copy.
    const raviKey = await unlockMemberKey(ravi.stored, "ravi's long passphrase");
    await expect(unwrapFormKey(forAsha, raviKey)).rejects.toBeDefined();

    // Asha shares: the form key is wrapped again for Ravi.
    const jwk = await unwrapFormKeyJwk(forAsha, ashaKey);
    const forRavi = await wrapFormKey(jwk, ravi.stored.publicKey);
    const again = await decryptAnswers(
      sealed.encryption!.envelope,
      await unwrapFormKey(forRavi, raviKey),
    );
    expect(again.answers.q3).toBe("Asthma since childhood");

    // After a rotation, a new response is sealed to a key Ravi never had.
    const rotated = await createFormKey();
    const later = await sealSubmission(
      { kid: 2, publicKey: rotated.publicKey, questionIds: ["q3"] },
      { q3: "Penicillin allergy" },
      new Map(),
    );
    await expect(
      decryptAnswers(later.encryption!.envelope, await unwrapFormKey(forRavi, raviKey)),
    ).rejects.toBeDefined();
  });

  it("changing the passphrase keeps the same key", async () => {
    const made = await createMemberKey("first long passphrase", ROUNDS);
    const changed = await changePassphrase(
      made.stored,
      "first long passphrase",
      "second long passphrase",
      ROUNDS,
    );
    expect(changed.publicKey).toEqual(made.stored.publicKey);
    expect(changed.encryptedPrivateKey).not.toBe(made.stored.encryptedPrivateKey);
    await expect(
      unlockMemberKey(changed, "second long passphrase"),
    ).resolves.toBeDefined();
    await expect(
      unlockMemberKey(changed, "first long passphrase"),
    ).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("the recovery file needs its own recovery code, and restores the same key", async () => {
    const made = await createMemberKey("forgotten passphrase", ROUNDS);
    const code = createRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
    const file = await createRecoveryFile(made.privateJwk, code, ROUNDS);
    const text = JSON.stringify(file);
    // The private key isn't in the file in plain form.
    expect(text).not.toContain(made.privateJwk.d);
    const parsed = parseRecoveryFile(text);
    await expect(
      restoreFromRecoveryFile(
        parsed,
        "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA",
        "new passphrase!",
        ROUNDS,
      ),
    ).rejects.toBeInstanceOf(BadRecoveryFileError);
    const restored = await restoreFromRecoveryFile(
      parsed,
      code.toLowerCase().replace(/-/g, " "),
      "brand new passphrase",
      ROUNDS,
    );
    expect(restored.publicKey).toEqual(made.stored.publicKey);
    expect(restored.fingerprint).toBe(made.stored.fingerprint);
    await expect(
      unlockMemberKey(restored, "brand new passphrase"),
    ).resolves.toBeDefined();
    expect(() => parseRecoveryFile("not json")).toThrow(BadRecoveryFileError);
  });

  it("names the recovery file after the member and the day", () => {
    expect(recoveryFileName("Ravi Menon", "2026-12-16")).toBe(
      "haikuform-key-ravi-menon-2026-12-16.hkkey",
    );
  });

  it("a 20 MB file is encrypted with its own key and opens after decryption", async () => {
    const bytes = new Uint8Array(20 * 1024 * 1024);
    for (let i = 0; i < bytes.length; i += 4096) bytes[i] = i % 251;
    const sealed = await encryptFile(bytes.buffer);
    expect(sealed.ciphertext.byteLength).toBe(bytes.length + 16);
    const form = await createFormKey();
    const submission = await sealSubmission(
      { kid: 1, publicKey: form.publicKey, questionIds: ["q6"] },
      { q6: "6f1c1a3e-0000-4000-8000-000000000001" },
      new Map([
        [
          "6f1c1a3e-0000-4000-8000-000000000001",
          {
            key: sealed.key,
            iv: sealed.iv,
            name: "card.jpg",
            type: "image/jpeg",
            size: bytes.length,
          },
        ],
      ]),
    );
    const formKey = await (async () => {
      const reader = await createMemberKey("reader passphrase", ROUNDS);
      const wrapped = await wrapFormKey(form.privateJwk, reader.stored.publicKey);
      return unwrapFormKey(
        wrapped,
        await unlockMemberKey(reader.stored, "reader passphrase"),
      );
    })();
    const opened = await decryptAnswers(submission.encryption!.envelope, formKey);
    const ref = opened.answers.q6;
    expect(isEncryptedFileRef(ref)).toBe(true);
    if (!isEncryptedFileRef(ref)) return;
    expect(ref.name).toBe("card.jpg");
    const plain = new Uint8Array(await decryptFile(sealed.ciphertext, ref));
    expect(plain.length).toBe(bytes.length);
    expect(plain[4096]).toBe(bytes[4096]);
  });
});
