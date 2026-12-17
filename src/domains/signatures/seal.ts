import forge from "node-forge";
import { PDFDocument } from "pdf-lib";
import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";
import { P12Signer } from "@signpdf/signer-p12";
import signpdf from "@signpdf/signpdf";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * The seal (P3 spec 28): a PAdES-style digital signature over the whole
 * signed copy, with Haikuform's own key. PDF readers show the file is
 * unchanged since sealing; the certificate is self-issued, so Adobe says
 * the identity isn't verified (the audit page explains). The key and
 * certificate are made the first time anything is sealed and kept in
 * Supabase Vault (PKCS#12, base64); the first one stored wins.
 */

let cached: Buffer | null = null;

export function makeSealKey(): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = `01${forge.util.bytesToHex(forge.random.getBytesSync(8))}`;
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 20 * 365 * 24 * 3600 * 1000);
  const name = [
    { name: "commonName", value: "Haikuform document seal" },
    { name: "organizationName", value: "Haikuform" },
  ];
  cert.setSubject(name);
  cert.setIssuer(name);
  cert.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", digitalSignature: true, nonRepudiation: true },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], "", {
    algorithm: "aes256",
  });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary");
}

async function sealKey(admin: Client): Promise<Buffer> {
  if (cached) return cached;
  const { data: stored, error } = await admin.rpc("signing_seal_key");
  if (error) throw new Error(`seal key: ${error.message}`);
  if (stored) {
    cached = Buffer.from(stored, "base64");
    return cached;
  }
  const { data: kept, error: storeError } = await admin.rpc("signing_seal_key_store", {
    p_p12: makeSealKey().toString("base64"),
  });
  if (storeError || !kept)
    throw new Error(`seal key: ${storeError?.message ?? "not stored"}`);
  cached = Buffer.from(kept, "base64");
  return cached;
}

/** Seals a signed copy; returns the final bytes. */
export async function sealPdf(
  admin: Client,
  bytes: Uint8Array,
  meta: { reason: string; location: string },
): Promise<Uint8Array> {
  const key = await sealKey(admin);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  pdflibAddPlaceholder({
    pdfDoc: doc,
    reason: meta.reason,
    contactInfo: "",
    name: "Haikuform",
    location: meta.location,
    signatureLength: 8192,
  });
  const unsigned = Buffer.from(await doc.save({ useObjectStreams: false }));
  const signed = await signpdf.sign(unsigned, new P12Signer(key, { passphrase: "" }));
  return new Uint8Array(signed);
}
