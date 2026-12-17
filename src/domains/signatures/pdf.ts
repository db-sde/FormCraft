import "regenerator-runtime/runtime";
import { createHash } from "node:crypto";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  type PDFPage,
} from "pdf-lib";
import { FontStack, FILL_SUBSETS } from "@/domains/documents/pdf";
import { clampPage, FIELD_KINDS, type FieldKind, type FieldInput } from "./setup";

/**
 * The PDF side of e-signatures (P3 spec 28): fields a template placed
 * with {{sign.signerN}} tags, the signed copy (signatures, initials,
 * names, dates, text and ticks drawn onto the original pages, form
 * fields flattened), its audit certificate page, and the footer on
 * every page. Sealing (the digital signature) is in seal.ts.
 */

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Where a template's signing box points while printing (never a real
 * address); the printed PDF keeps each box as a link with its place. */
export const TAG_HOST = "sign.haikuform.invalid";
const TAG_ROLE: Record<string, FieldKind> = {
  sign: "signature",
  initials: "initials",
  date_signed: "date_signed",
};

/**
 * Turns the signing boxes of a template (spec 29's `hk-sign` spans) into
 * links the printer keeps, so their places can be read back from the PDF.
 * Only boxes Haikuform made are touched: answers are escaped, so they
 * never contain this markup.
 */
export function markSignBoxes(html: string): string {
  return html.replace(
    /<span class="hk-sign hk-sign-(sign|initials|date_signed)" data-signer="(signer\d{1,2})" data-role="\1">([^<]*)<\/span>/g,
    (_whole, role: string, signer: string, label: string) =>
      `<a class="hk-sign hk-sign-${role}" href="https://${TAG_HOST}/${signer}/${role}" style="color:inherit;text-decoration:none">${label}</a>`,
  );
}

/** Word templates print the boxes as "[Signature · signer 2]" text. */
export function markWordSignBoxes(html: string): string {
  return html.replace(
    /\[(Signature|Initials|Date signed) · signer (\d{1,2})\]/g,
    (_whole, what: string, n: string) => {
      const role =
        what === "Signature" ? "sign" : what === "Initials" ? "initials" : "date_signed";
      return `<a class="hk-sign hk-sign-${role}" href="https://${TAG_HOST}/signer${n}/${role}" style="color:inherit;text-decoration:none;display:inline-block;min-width:140px;border-bottom:1px solid #999">${what} · signer ${n}</a>`;
    },
  );
}

export type PlacedField = Omit<FieldInput, "id"> & { id: string };

/**
 * Reads the signing boxes back from a printed template: each link to
 * TAG_HOST becomes a field for that signer, sized for its kind, and the
 * link is removed (the signed copy has no dead links).
 */
export async function takeTagFields(
  bytes: Uint8Array,
): Promise<{ bytes: Uint8Array; fields: PlacedField[] }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const fields: PlacedField[] = [];
  let any = false;
  doc.getPages().forEach((page, index) => {
    let changed = false;
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) return;
    const keep: number[] = [];
    for (let i = 0; i < annots.size(); i += 1) {
      const annot = annots.lookupMaybe(i, PDFDict);
      const action = annot?.lookupMaybe(PDFName.of("A"), PDFDict);
      const raw = action?.lookup(PDFName.of("URI"));
      const uri =
        raw instanceof PDFString || raw instanceof PDFHexString ? raw.decodeText() : "";
      const match = new RegExp(
        `^https://${TAG_HOST.replace(/\./g, "\\.")}/signer(\\d{1,2})/(sign|initials|date_signed)$`,
      ).exec(uri);
      const rect = annot?.lookupMaybe(PDFName.of("Rect"), PDFArray);
      if (!match || !rect) {
        keep.push(i);
        continue;
      }
      const [x1, y1, x2, y2] = rect.asArray().map((n) => Number(n.toString()));
      const kind = TAG_ROLE[match[2]];
      const slot = Number(match[1]);
      const height = kind === "signature" ? 44 : kind === "initials" ? 36 : 18;
      const width = Math.max(x2 - x1, kind === "initials" ? 60 : 120);
      if (slot >= 1 && slot <= 10) {
        fields.push({
          id: `tag_${index + 1}_${i}`,
          slot,
          kind,
          page: index + 1,
          // The box sits on the label's line, growing upwards.
          rect: [round(x1), round(Math.min(y1, y2)), round(width), height],
          required: true,
        });
      }
      changed = true;
      any = true;
    }
    if (changed) {
      const next = doc.context.obj(keep.map((i) => annots.get(i)));
      page.node.set(PDFName.of("Annots"), next);
    }
  });
  return { bytes: any ? await doc.save() : bytes, fields };
}

const round = (n: number) => Math.round(n * 100) / 100;

export type StampSigner = {
  slot: number;
  name: string;
  email: string;
  label: string | null;
  signedAt: string | null;
  signatureKind: "typed" | "drawn" | null;
  signaturePng: Uint8Array | null;
  initialsPng: Uint8Array | null;
  values: Record<string, string | boolean>;
  ip: string | null;
  device: string;
};

export type AuditLine = { at: string; who: string; event: string; ip: string | null };

export type StampInput = {
  requestId: string;
  title: string;
  workspaceName: string;
  originalSha256: string;
  timeZone: string;
  verifyUrl: string;
  fields: PlacedField[];
  signers: StampSigner[];
  events: AuditLine[];
  sealedAt: string;
};

const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.4, 0.38);
const LINE = rgb(0.85, 0.84, 0.82);

function dateIn(iso: string, timeZone: string, withTime = false): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
    timeZone,
  }).format(new Date(iso));
}
const utc = (iso: string) =>
  `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Text set in Noto (any script it covers), cut to fit a width. */
async function drawLine(
  page: PDFPage,
  fonts: FontStack,
  text: string,
  x: number,
  y: number,
  size: number,
  opts: { weight?: 400 | 700; color?: ReturnType<typeof rgb>; maxWidth?: number } = {},
) {
  const weight = opts.weight ?? 400;
  let value = text;
  if (opts.maxWidth) {
    while (value.length > 1 && (await fonts.width(value, size, weight)) > opts.maxWidth) {
      value = `${value.slice(0, -2)}…`;
    }
  }
  let cx = x;
  for (const run of await fonts.runs(value, weight)) {
    page.drawText(run.text, { x: cx, y, size, font: run.font, color: opts.color ?? INK });
    cx += run.font.widthOfTextAtSize(run.text, size);
  }
}

/**
 * The signed copy: every field drawn onto the original's pages, form
 * fields flattened, the footer on each page, and the audit certificate
 * page(s) after them. Not yet sealed.
 */
export async function stampDocument(
  original: Uint8Array,
  input: StampInput,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const fonts = new FontStack(doc, FILL_SUBSETS);
  try {
    doc.getForm().flatten();
  } catch {
    // A form that can't be flattened keeps its fields; they're read-only
    // once sealed anyway.
  }
  const pages = doc.getPages();
  const bySlot = new Map(input.signers.map((s) => [s.slot, s]));
  const images = new Map<Uint8Array, Awaited<ReturnType<typeof doc.embedPng>>>();
  const png = async (bytes: Uint8Array) => {
    let image = images.get(bytes);
    if (!image) {
      image = await doc.embedPng(bytes);
      images.set(bytes, image);
    }
    return image;
  };

  for (const field of input.fields) {
    if (!FIELD_KINDS.includes(field.kind)) continue;
    const signer = bySlot.get(field.slot);
    if (!signer) continue;
    const page = pages[clampPage(field.page, pages.length) - 1];
    const [x, y, w, h] = field.rect;
    if (field.kind === "signature" || field.kind === "initials") {
      const bytes = field.kind === "signature" ? signer.signaturePng : signer.initialsPng;
      if (!bytes) continue;
      const image = await png(bytes);
      const scale = Math.min(w / image.width, h / image.height);
      const iw = image.width * scale;
      const ih = image.height * scale;
      page.drawImage(image, {
        x: x + (w - iw) / 2,
        y: y + (h - ih) / 2,
        width: iw,
        height: ih,
      });
      continue;
    }
    if (field.kind === "checkbox") {
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        borderColor: INK,
        borderWidth: 0.8,
      });
      if (signer.values[field.id] === true) {
        page.drawLine({
          start: { x: x + w * 0.2, y: y + h * 0.5 },
          end: { x: x + w * 0.42, y: y + h * 0.22 },
          thickness: 1.4,
          color: INK,
        });
        page.drawLine({
          start: { x: x + w * 0.42, y: y + h * 0.22 },
          end: { x: x + w * 0.82, y: y + h * 0.8 },
          thickness: 1.4,
          color: INK,
        });
      }
      continue;
    }
    const text =
      field.kind === "date_signed"
        ? signer.signedAt
          ? dateIn(signer.signedAt, input.timeZone)
          : ""
        : field.kind === "full_name"
          ? signer.name
          : String(signer.values[field.id] ?? "");
    if (!text) continue;
    const size = Math.max(6, Math.min(11, h * 0.7));
    await drawLine(page, fonts, text, x + 1, y + (h - size) / 2 + 1, size, {
      maxWidth: w - 2,
    });
  }

  // Footer on the document's own pages.
  const footer = `Signed with Haikuform · Request ${input.requestId} · Check this copy at ${input.verifyUrl}`;
  for (const page of pages) {
    const { width } = page.getSize();
    await drawLine(page, fonts, footer, 24, 10, 6.5, {
      color: MUTED,
      maxWidth: width - 48,
    });
  }

  await auditPages(doc, fonts, input, bySlot);
  return doc.save({ useObjectStreams: false });
}

/** The audit certificate (A4): document, original hash, each signer with
 * their signature and events (workspace time zone and UTC). */
async function auditPages(
  doc: PDFDocument,
  fonts: FontStack,
  input: StampInput,
  bySlot: Map<number, StampSigner>,
) {
  const W = 595.28;
  const H = 841.89;
  const M = 48;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const need = (h: number) => {
    if (y - h < M + 20) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const line = async (
    text: string,
    size = 9.5,
    opts: {
      weight?: 400 | 700;
      color?: ReturnType<typeof rgb>;
      x?: number;
      gap?: number;
    } = {},
  ) => {
    need(size + 6);
    await drawLine(page, fonts, text, opts.x ?? M, y - size, size, {
      weight: opts.weight,
      color: opts.color,
      maxWidth: W - M - (opts.x ?? M),
    });
    y -= size + (opts.gap ?? 5);
  };

  await line("Audit certificate", 18, { weight: 700, gap: 10 });
  await line(input.title, 11, { weight: 700 });
  await line(`From ${input.workspaceName}`, 9.5, { color: MUTED, gap: 12 });
  await line(`Request ${input.requestId}`, 9);
  await line(`Original document SHA-256: ${input.originalSha256}`, 8);
  await line(
    `Sealed ${dateIn(input.sealedAt, input.timeZone, true)} (${input.timeZone}) · ${utc(input.sealedAt)}`,
    9,
    { gap: 14 },
  );

  for (const signer of [...bySlot.values()].sort((a, b) => a.slot - b.slot)) {
    need(120);
    page.drawLine({
      start: { x: M, y },
      end: { x: W - M, y },
      thickness: 0.6,
      color: LINE,
    });
    y -= 12;
    await line(`${signer.name}${signer.label ? `, ${signer.label}` : ""}`, 11, {
      weight: 700,
    });
    await line(signer.email, 9, { color: MUTED });
    await line(
      `IP address ${signer.ip ?? "not recorded"} · ${signer.device || "Device not recorded"}`,
      8.5,
      { color: MUTED },
    );
    if (signer.signedAt) {
      await line(
        `Signed ${dateIn(signer.signedAt, input.timeZone, true)} · ${utc(signer.signedAt)} · ${signer.signatureKind ?? ""} signature`,
        8.5,
      );
    }
    if (signer.signaturePng) {
      need(56);
      const image = await doc.embedPng(signer.signaturePng);
      const scale = Math.min(150 / image.width, 50 / image.height);
      page.drawImage(image, {
        x: M,
        y: y - image.height * scale,
        width: image.width * scale,
        height: image.height * scale,
      });
      y -= image.height * scale + 6;
    }
    y -= 6;
  }

  need(40);
  page.drawLine({
    start: { x: M, y },
    end: { x: W - M, y },
    thickness: 0.6,
    color: LINE,
  });
  y -= 14;
  await line("Events", 11, { weight: 700, gap: 8 });
  for (const e of input.events) {
    await line(
      `${dateIn(e.at, input.timeZone, true)} · ${utc(e.at)}   ${e.who}: ${e.event}${e.ip ? ` · ${e.ip}` : ""}`,
      7.8,
      { gap: 4 },
    );
  }
  y -= 10;
  const notes = [
    "These are simple electronic signatures. Each signer opened a private link sent to their email and agreed to sign electronically.",
    "Haikuform sealed this file with its own digital seal. PDF readers show the file is unchanged since sealing; Adobe also says the signer's identity is not verified, because the seal's certificate is issued by Haikuform itself, not by an outside certificate authority.",
    `Anyone can check a copy at ${input.verifyUrl}: the file is checked in their browser and never uploaded.`,
  ];
  for (const note of notes) {
    for (const part of await wrap(fonts, note, 8.5, W - 2 * M)) {
      await line(part, 8.5, { color: MUTED, gap: 3 });
    }
    y -= 4;
  }
}

async function wrap(fonts: FontStack, text: string, size: number, width: number) {
  const out: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (current && (await fonts.width(next, size, 400)) > width) {
      out.push(current);
      current = word;
    } else current = next;
  }
  if (current) out.push(current);
  return out;
}

/** "Chrome, Android" from a user agent. */
export function deviceOf(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "";
  return os ? `${browser}, ${os}` : browser;
}
