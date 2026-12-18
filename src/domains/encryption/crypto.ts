/**
 * Encrypted forms (P3 spec 38): every cryptographic step, on the
 * browser's own Web Crypto API (no outside service, nothing home-made).
 * Runs in the respondent's and the member's browser; Node's
 * `globalThis.crypto` runs the same code in tests. The server never
 * imports the decrypting half of this file.
 *
 * - Personal key: ECDH P-256. The private key is kept AES-256-GCM
 *   encrypted under PBKDF2-SHA-256 (600,000 rounds, 16-byte salt) of the
 *   member's passphrase.
 * - Form key: ECDH P-256. Its private key is wrapped for each reader:
 *   a one-time key pair agrees a secret with the reader's public key
 *   (ECDH, then HKDF-SHA-256), which AES-GCM encrypts the private key.
 * - Answers: the same scheme with the form's public key.
 * - Files: their own random AES-256-GCM key, kept inside the answers.
 */

export const KDF_ITERATIONS = 600_000;
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const INFO_ANSWERS = "haikuform-answers-v1";
const INFO_WRAP = "haikuform-wrap-v1";
const INFO_RECOVERY = "haikuform-recovery-v1";

export type PublicJwk = { kty: "EC"; crv: "P-256"; x: string; y: string };
export type PrivateJwk = PublicJwk & { d: string };

/** The ciphertext envelope a response carries. */
export type Envelope = {
  v: 1;
  /** The form key version it was encrypted for. */
  kid: number;
  /** The respondent's one-time public key. */
  epk: PublicJwk;
  iv: string;
  ct: string;
};

/** What a member's key looks like on the server. */
export type StoredMemberKey = {
  publicKey: PublicJwk;
  encryptedPrivateKey: string;
  salt: string;
  iterations: number;
  iv: string;
  fingerprint: string;
};

export type WrappedKey = { wrapped: string; epk: PublicJwk; iv: string };

export class WrongPassphraseError extends Error {
  constructor() {
    super("That passphrase didn't unlock your key.");
  }
}

export class BadRecoveryFileError extends Error {
  constructor(message = "That recovery file or code didn't work.") {
    super(message);
  }
}

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error("This browser can't encrypt (Web Crypto is missing).");
  return c.subtle;
}

// --- bytes ---------------------------------------------------------------------

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  globalThis.crypto.getRandomValues(out);
  return out;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function publicPart(jwk: JsonWebKey): PublicJwk {
  return { kty: "EC", crv: "P-256", x: String(jwk.x), y: String(jwk.y) };
}

// --- fingerprints --------------------------------------------------------------

/** The first 16 hex characters of the SHA-256 of the public key, in
 * groups of 4: "3F2A 91C0 7B4E D218". */
export async function fingerprintOf(publicKey: PublicJwk): Promise<string> {
  const canonical = JSON.stringify({
    crv: publicKey.crv,
    kty: publicKey.kty,
    x: publicKey.x,
    y: publicKey.y,
  });
  const hash = new Uint8Array(
    await subtle().digest("SHA-256", encoder.encode(canonical)),
  );
  const hex = Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return hex.match(/.{4}/g)!.join(" ");
}

// --- ECDH + HKDF ---------------------------------------------------------------

async function importPublic(jwk: PublicJwk): Promise<CryptoKey> {
  return subtle().importKey("jwk", { ...jwk, ext: true }, CURVE, true, []);
}

async function importPrivate(jwk: PrivateJwk, extractable: boolean): Promise<CryptoKey> {
  return subtle().importKey("jwk", { ...jwk, ext: extractable }, CURVE, extractable, [
    "deriveBits",
  ]);
}

/** AES-256-GCM key from an ECDH secret, bound to both public keys. */
async function sharedKey(
  privateKey: CryptoKey,
  publicKey: PublicJwk,
  ephemeral: PublicJwk,
  info: string,
): Promise<CryptoKey> {
  const bits = await subtle().deriveBits(
    { name: "ECDH", public: await importPublic(publicKey) },
    privateKey,
    256,
  );
  const hkdf = await subtle().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode(`${ephemeral.x}.${ephemeral.y}`),
      info: encoder.encode(info),
    },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypts bytes to a public key with a one-time key pair. */
async function sealTo(
  recipient: PublicJwk,
  plaintext: Uint8Array<ArrayBuffer>,
  info: string,
): Promise<{ epk: PublicJwk; iv: string; ct: string }> {
  const oneTime = (await subtle().generateKey(CURVE, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const epk = publicPart(await subtle().exportKey("jwk", oneTime.publicKey));
  const key = await sharedKey(oneTime.privateKey, recipient, epk, info);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { epk, iv: toBase64(iv), ct: toBase64(ct) };
}

async function openWith(
  privateKey: CryptoKey,
  sealed: { epk: PublicJwk; iv: string; ct: string },
  info: string,
): Promise<Uint8Array> {
  const key = await sharedKey(privateKey, sealed.epk, sealed.epk, info);
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromBase64(sealed.iv) },
    key,
    fromBase64(sealed.ct),
  );
  return new Uint8Array(plain);
}

// --- passphrase ----------------------------------------------------------------

async function passphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const base = await subtle().importKey(
    "raw",
    encoder.encode(passphrase.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function lockPrivateKey(
  privateJwk: PrivateJwk,
  passphrase: string,
  iterations = KDF_ITERATIONS,
): Promise<{
  encryptedPrivateKey: string;
  salt: string;
  iv: string;
  iterations: number;
}> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await passphraseKey(passphrase, salt, iterations);
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(privateJwk)),
  );
  return {
    encryptedPrivateKey: toBase64(ct),
    salt: toBase64(salt),
    iv: toBase64(iv),
    iterations,
  };
}

async function unlockPrivateJwk(
  stored: StoredMemberKey,
  passphrase: string,
): Promise<PrivateJwk> {
  const key = await passphraseKey(passphrase, fromBase64(stored.salt), stored.iterations);
  try {
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(stored.iv) },
      key,
      fromBase64(stored.encryptedPrivateKey),
    );
    return JSON.parse(decoder.decode(plain)) as PrivateJwk;
  } catch {
    throw new WrongPassphraseError();
  }
}

// --- personal keys -------------------------------------------------------------

export type NewMemberKey = {
  stored: StoredMemberKey;
  /** For the recovery file, made once and then dropped. */
  privateJwk: PrivateJwk;
};

/** A new personal key pair, locked with the passphrase. */
export async function createMemberKey(
  passphrase: string,
  iterations = KDF_ITERATIONS,
): Promise<NewMemberKey> {
  const pair = (await subtle().generateKey(CURVE, true, ["deriveBits"])) as CryptoKeyPair;
  const privateJwk = (await subtle().exportKey("jwk", pair.privateKey)) as PrivateJwk;
  const publicKey = publicPart(await subtle().exportKey("jwk", pair.publicKey));
  const locked = await lockPrivateKey(
    { kty: "EC", crv: "P-256", x: publicKey.x, y: publicKey.y, d: privateJwk.d },
    passphrase,
    iterations,
  );
  return {
    stored: { publicKey, ...locked, fingerprint: await fingerprintOf(publicKey) },
    privateJwk: { ...publicKey, d: privateJwk.d },
  };
}

/** Unlocks the personal key: a non-extractable key held only in memory.
 * A wrong passphrase throws WrongPassphraseError (nothing is sent). */
export async function unlockMemberKey(
  stored: StoredMemberKey,
  passphrase: string,
): Promise<CryptoKey> {
  return importPrivate(await unlockPrivateJwk(stored, passphrase), false);
}

/** The personal key in plain form, for a new recovery file (dropped
 * right after). A wrong passphrase throws WrongPassphraseError. */
export async function exportMemberKey(
  stored: StoredMemberKey,
  passphrase: string,
): Promise<PrivateJwk> {
  return unlockPrivateJwk(stored, passphrase);
}

/** "Change passphrase": the same key pair, locked again. */
export async function changePassphrase(
  stored: StoredMemberKey,
  oldPassphrase: string,
  newPassphrase: string,
  iterations = KDF_ITERATIONS,
): Promise<StoredMemberKey> {
  const jwk = await unlockPrivateJwk(stored, oldPassphrase);
  return { ...stored, ...(await lockPrivateKey(jwk, newPassphrase, iterations)) };
}

// --- recovery file -------------------------------------------------------------

/** The recovery file, locked with its own recovery code (owner's
 * decision for the pack: not the spec's unprotected file). */
export type RecoveryFile = {
  kind: "haikuform-key";
  v: 1;
  fingerprint: string;
  publicKey: PublicJwk;
  salt: string;
  iterations: number;
  iv: string;
  ct: string;
};

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** "K7QM-2XRD-9VHT-PL4C-WN6E-3JFA": 120 bits, shown once. */
export function createRecoveryCode(): string {
  const bytes = randomBytes(24);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return chars.join("").match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function createRecoveryFile(
  key: NewMemberKey["privateJwk"],
  code: string,
  iterations = KDF_ITERATIONS,
): Promise<RecoveryFile> {
  const publicKey = publicPart(key);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const aes = await passphraseKey(
    `${INFO_RECOVERY}:${normalizeRecoveryCode(code)}`,
    salt,
    iterations,
  );
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv },
    aes,
    encoder.encode(JSON.stringify(key)),
  );
  return {
    kind: "haikuform-key",
    v: 1,
    fingerprint: await fingerprintOf(publicKey),
    publicKey,
    salt: toBase64(salt),
    iterations,
    iv: toBase64(iv),
    ct: toBase64(ct),
  };
}

export function parseRecoveryFile(text: string): RecoveryFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BadRecoveryFileError("That isn't a Haikuform recovery file.");
  }
  const file = parsed as Partial<RecoveryFile>;
  if (
    file?.kind !== "haikuform-key" ||
    file.v !== 1 ||
    typeof file.ct !== "string" ||
    typeof file.salt !== "string" ||
    typeof file.iv !== "string" ||
    typeof file.iterations !== "number" ||
    !file.publicKey
  ) {
    throw new BadRecoveryFileError("That isn't a Haikuform recovery file.");
  }
  return file as RecoveryFile;
}

/** "Forgot passphrase": opens the recovery file with its code and locks
 * the same key with a new passphrase. */
export async function restoreFromRecoveryFile(
  file: RecoveryFile,
  code: string,
  newPassphrase: string,
  iterations = KDF_ITERATIONS,
): Promise<StoredMemberKey> {
  const aes = await passphraseKey(
    `${INFO_RECOVERY}:${normalizeRecoveryCode(code)}`,
    fromBase64(file.salt),
    file.iterations,
  );
  let jwk: PrivateJwk;
  try {
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(file.iv) },
      aes,
      fromBase64(file.ct),
    );
    jwk = JSON.parse(decoder.decode(plain)) as PrivateJwk;
  } catch {
    throw new BadRecoveryFileError();
  }
  const publicKey = publicPart(jwk);
  return {
    publicKey,
    ...(await lockPrivateKey(jwk, newPassphrase, iterations)),
    fingerprint: await fingerprintOf(publicKey),
  };
}

/** haikuform-key-ravi-menon-2026-12-16.hkkey */
export function recoveryFileName(name: string, day: string): string {
  const slug =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "member";
  return `haikuform-key-${slug}-${day}.hkkey`;
}

// --- form keys -----------------------------------------------------------------

export type NewFormKey = {
  publicKey: PublicJwk;
  fingerprint: string;
  privateJwk: PrivateJwk;
};

export async function createFormKey(): Promise<NewFormKey> {
  const pair = (await subtle().generateKey(CURVE, true, ["deriveBits"])) as CryptoKeyPair;
  const jwk = (await subtle().exportKey("jwk", pair.privateKey)) as PrivateJwk;
  const publicKey = publicPart(await subtle().exportKey("jwk", pair.publicKey));
  return {
    publicKey,
    fingerprint: await fingerprintOf(publicKey),
    privateJwk: { ...publicKey, d: jwk.d },
  };
}

/** Wraps the form's private key for one reader's public key. */
export async function wrapFormKey(
  formPrivate: PrivateJwk,
  readerPublic: PublicJwk,
): Promise<WrappedKey> {
  const sealed = await sealTo(
    readerPublic,
    encoder.encode(JSON.stringify(formPrivate)),
    INFO_WRAP,
  );
  return { wrapped: sealed.ct, epk: sealed.epk, iv: sealed.iv };
}

/** The form's private key as JWK, for wrapping it again for a teammate
 * (kept only for the length of the share). */
export async function unwrapFormKeyJwk(
  grant: WrappedKey,
  memberPrivate: CryptoKey,
): Promise<PrivateJwk> {
  const plain = await openWith(
    memberPrivate,
    { epk: grant.epk, iv: grant.iv, ct: grant.wrapped },
    INFO_WRAP,
  );
  return JSON.parse(decoder.decode(plain)) as PrivateJwk;
}

/** The form's private key, non-extractable, for reading answers. */
export async function unwrapFormKey(
  grant: WrappedKey,
  memberPrivate: CryptoKey,
): Promise<CryptoKey> {
  return importPrivate(await unwrapFormKeyJwk(grant, memberPrivate), false);
}

// --- answers -------------------------------------------------------------------

/** What an envelope holds: the encrypted answers by question id, and
 * any stored calculation that used them. */
export type EncryptedContent = {
  answers: Record<string, unknown>;
  calculations?: Record<string, number>;
};

export async function encryptAnswers(
  formPublic: PublicJwk,
  kid: number,
  content: EncryptedContent,
): Promise<Envelope> {
  const sealed = await sealTo(
    formPublic,
    encoder.encode(JSON.stringify(content)),
    `${INFO_ANSWERS}:${kid}`,
  );
  return { v: 1, kid, ...sealed };
}

export async function decryptAnswers(
  envelope: Envelope,
  formPrivate: CryptoKey,
): Promise<EncryptedContent> {
  const plain = await openWith(formPrivate, envelope, `${INFO_ANSWERS}:${envelope.kid}`);
  return JSON.parse(decoder.decode(plain)) as EncryptedContent;
}

// --- files ---------------------------------------------------------------------

/** How a file encrypted with its own key is described inside the
 * answers: the upload id the server knows, and how to open it. */
export type EncryptedFileRef = {
  encryptedFile: true;
  uploadId: string;
  key: string;
  iv: string;
  name: string;
  type: string;
  size: number;
};

export async function encryptFile(
  bytes: ArrayBuffer,
): Promise<{ ciphertext: ArrayBuffer; key: string; iv: string }> {
  const raw = randomBytes(32);
  const iv = randomBytes(12);
  const key = await subtle().importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await subtle().encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { ciphertext, key: toBase64(raw), iv: toBase64(iv) };
}

export async function decryptFile(
  ciphertext: ArrayBuffer,
  ref: Pick<EncryptedFileRef, "key" | "iv">,
): Promise<ArrayBuffer> {
  const key = await subtle().importKey("raw", fromBase64(ref.key), "AES-GCM", false, [
    "decrypt",
  ]);
  return subtle().decrypt({ name: "AES-GCM", iv: fromBase64(ref.iv) }, key, ciphertext);
}

// --- a submission --------------------------------------------------------------

function answered(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

/**
 * The respondent's browser, at submit: the answers to encrypted
 * questions (and stored calculations that used them) sealed to the
 * form's key, the rest left plain. A file answer becomes its upload id
 * with the key it was encrypted with.
 */
export async function sealSubmission(
  encryption: { kid: number; publicKey: PublicJwk; questionIds: readonly string[] },
  answers: Record<string, unknown>,
  files: ReadonlyMap<string, Omit<EncryptedFileRef, "encryptedFile" | "uploadId">>,
  calculations: Record<string, number> = {},
): Promise<{
  plain: Record<string, unknown>;
  encryption?: { envelope: Envelope; answered: string[] };
}> {
  const ids = new Set(encryption.questionIds);
  const plain: Record<string, unknown> = {};
  const secret: Record<string, unknown> = {};
  for (const [id, value] of Object.entries(answers)) {
    if (!ids.has(id)) {
      plain[id] = value;
      continue;
    }
    if (!answered(value)) continue;
    const file = typeof value === "string" ? files.get(value) : undefined;
    secret[id] = file
      ? ({
          encryptedFile: true,
          uploadId: value as string,
          ...file,
        } satisfies EncryptedFileRef)
      : value;
  }
  const ids2 = Object.keys(secret);
  if (ids2.length === 0) return { plain };
  const envelope = await encryptAnswers(encryption.publicKey, encryption.kid, {
    answers: secret,
    ...(Object.keys(calculations).length ? { calculations } : {}),
  });
  return { plain, encryption: { envelope, answered: ids2 } };
}

export function isEncryptedFileRef(value: unknown): value is EncryptedFileRef {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { encryptedFile?: unknown }).encryptedFile === true &&
    typeof (value as { uploadId?: unknown }).uploadId === "string"
  );
}
