import {
  EncryptedPDFError,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRef,
  PDFWidgetAnnotation,
  PDFRadioGroup,
  PDFSignature,
  PDFStream,
  PDFString,
  PDFTextField,
  decodePDFRawStream,
  type PDFField as LibField,
  type PDFRawStream,
} from "pdf-lib";
import {
  FILL_TIMEOUT_MS,
  MAX_FIELDS,
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  readingOrder,
  type FieldKind,
  type PdfField,
  type Rect,
} from "./fields";

/**
 * Reads an uploaded PDF (P3 spec 30): refuses locked, XFA-only, too large
 * or too long files with the spec's messages, and lists its AcroForm
 * fields (text, checkbox, radio group, dropdown, list, signature) with
 * each one's page and box. A scanned PDF with no fields is accepted; the
 * owner draws boxes onto it.
 */

export class PdfReadError extends Error {}

export type PdfInfo = {
  pageCount: number;
  pageSizes: [number, number][];
  fields: PdfField[];
  /** Kept with the template: says why the field list is empty. */
  noFields: boolean;
  /** A hybrid form's XFA part, ignored (the AcroForm part is filled). */
  hadXfa: boolean;
};

export const NO_FIELDS_NOTE = "No fields found. Draw boxes where the answers should go.";

function text(value: unknown): string | undefined {
  if (value instanceof PDFString || value instanceof PDFHexString)
    return value.decodeText();
  return undefined;
}

/** "dd/mm/yyyy" from a field's AFDate_FormatEx / KeystrokeEx script. */
function dateFormatOf(dict: PDFDict): string | undefined {
  const actions = dict.lookup(PDFName.of("AA"));
  if (!(actions instanceof PDFDict)) return undefined;
  for (const key of ["F", "K"]) {
    const action = actions.lookup(PDFName.of(key));
    if (!(action instanceof PDFDict)) continue;
    const js = action.lookup(PDFName.of("JS"));
    let script = text(js);
    if (!script && js instanceof PDFStream) {
      try {
        script = Buffer.from(decodePDFRawStream(js as PDFRawStream).decode()).toString(
          "latin1",
        );
      } catch {
        script = undefined;
      }
    }
    const m =
      script && /AFDate_(?:Format|Keystroke)Ex\(\s*["']([^"']{1,40})["']/.exec(script);
    if (m) return m[1];
  }
  return undefined;
}

function rectOf(widget: {
  getRectangle(): { x: number; y: number; width: number; height: number };
}): Rect {
  const r = widget.getRectangle();
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(r.x), round(r.y), round(Math.abs(r.width)), round(Math.abs(r.height))];
}

function kindOf(field: LibField): FieldKind | null {
  if (field instanceof PDFTextField) return "text";
  if (field instanceof PDFCheckBox) return "checkbox";
  if (field instanceof PDFRadioGroup) return "radio";
  if (field instanceof PDFDropdown) return "dropdown";
  if (field instanceof PDFOptionList) return "list";
  if (field instanceof PDFSignature) return "signature";
  return null; // push buttons hold nothing
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new PdfReadError("We couldn't read this PDF in time. Try a smaller file."),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Loads a PDF for reading or filling, with the spec's refusals. */
export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    // Parsing yields now and then, so the time limit can stop it.
    return await PDFDocument.load(bytes, { updateMetadata: false, parseSpeed: 1500 });
  } catch (error) {
    // pdf-lib's own error class doesn't survive instanceof in its ES5 build.
    if (
      error instanceof EncryptedPDFError ||
      /is encrypted/i.test(String((error as Error)?.message))
    ) {
      throw new PdfReadError(
        "This PDF is locked with a password. Remove the password and upload it again.",
      );
    }
    throw new PdfReadError(
      "This file isn't a PDF we can read. Save it as a PDF and try again.",
    );
  }
}

/** Whether the form has an XFA part (read before pdf-lib's getForm). */
export function hasXfaPart(doc: PDFDocument): boolean {
  const acro = doc.catalog.lookup(PDFName.of("AcroForm"));
  return acro instanceof PDFDict && acro.has(PDFName.of("XFA"));
}

export const XFA_MESSAGE =
  "This PDF uses XFA, which we can't fill. Open it in a PDF editor, save it as a standard PDF form, and upload it again.";

export async function readPdf(
  bytes: Uint8Array,
  timeoutMs = FILL_TIMEOUT_MS,
): Promise<PdfInfo> {
  if (bytes.byteLength > MAX_PDF_BYTES)
    throw new PdfReadError("This PDF is larger than 20 MB. Upload a smaller file.");
  if (Buffer.from(bytes.subarray(0, 1024)).toString("latin1").indexOf("%PDF-") === -1)
    throw new PdfReadError("This file isn't a PDF. Upload a .pdf file.");
  return withTimeout(read(bytes), timeoutMs);
}

async function read(bytes: Uint8Array): Promise<PdfInfo> {
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  if (pages.length > MAX_PDF_PAGES)
    throw new PdfReadError(
      `This PDF has ${pages.length} pages. We can fill up to ${MAX_PDF_PAGES}.`,
    );
  if (pages.length === 0) throw new PdfReadError("This PDF has no pages.");
  const pageSizes = pages.map((p) => {
    const { width, height } = p.getSize();
    return [Math.round(width * 100) / 100, Math.round(height * 100) / 100] as [
      number,
      number,
    ];
  });
  const pageIndex = new Map(pages.map((p, i) => [p.ref.toString(), i]));
  // Which page holds each box: its /P, else the page listing it.
  const annotPage = new Map<string, number>();
  pages.forEach((p, i) => {
    const annots = p.node.Annots();
    for (let k = 0; k < (annots?.size() ?? 0); k += 1) {
      const ref = annots!.get(k);
      if (ref instanceof PDFRef) annotPage.set(ref.toString(), i);
    }
  });
  const pageOfWidget = (w: PDFWidgetAnnotation): number | undefined => {
    const ref = doc.context.getObjectRef(w.dict);
    const listed = ref ? annotPage.get(ref.toString()) : undefined;
    if (listed !== undefined) return listed;
    const parent = w.P();
    return parent ? pageIndex.get(parent.toString()) : undefined;
  };

  // Before getForm(), which drops an XFA part without a word.
  const hasXfa = hasXfaPart(doc);
  const form = doc.getForm();
  let libFields: LibField[] = [];
  try {
    libFields = form.getFields();
  } catch {
    libFields = [];
  }
  if (hasXfa && libFields.length === 0) throw new PdfReadError(XFA_MESSAGE);

  const fields: PdfField[] = [];
  for (const field of libFields) {
    const kind = kindOf(field);
    if (!kind) continue;
    const widgets = field.acroField.getWidgets();
    if (!widgets.length) continue;
    const boxes = widgets.flatMap((w) => {
      const index = pageOfWidget(w);
      return index === undefined ? [] : [{ page: index, rect: rectOf(w) }];
    });
    if (!boxes.length) continue;
    const name = field.getName();
    const dict = field.acroField.dict;
    const out: PdfField = {
      id: name,
      pdfName: name,
      kind,
      page: boxes[0].page,
      rect: boxes[0].rect,
      drawn: false,
    };
    if (boxes.length > 1) out.more = boxes.slice(1);
    const tooltip = text(dict.lookup(PDFName.of("TU")))?.trim();
    if (tooltip) out.tooltip = tooltip.slice(0, 300);
    if (field instanceof PDFTextField) {
      const max = field.getMaxLength();
      if (max) out.maxLength = max;
      if (field.isCombed() && max) out.combCells = Math.min(max, 100);
      if (field.isMultiline()) out.multiline = true;
      const format = dateFormatOf(dict);
      if (format) {
        out.kind = "date";
        out.dateFormat = format;
      }
    }
    if (
      field instanceof PDFRadioGroup ||
      field instanceof PDFDropdown ||
      field instanceof PDFOptionList
    ) {
      out.options = field
        .getOptions()
        .slice(0, 200)
        .map((o) => o.slice(0, 200));
    }
    fields.push(out);
  }
  if (fields.length > MAX_FIELDS)
    throw new PdfReadError(
      `This PDF has ${fields.length} fields. We can fill up to ${MAX_FIELDS}.`,
    );
  return {
    pageCount: pages.length,
    pageSizes,
    fields: readingOrder(fields),
    noFields: fields.length === 0,
    hadXfa: hasXfa,
  };
}

/**
 * Keeps links across a new upload: a field with the same name and kind
 * keeps its link; the others are "New", and old ones "Removed".
 */
export function carryLinks<L>(
  before: PdfField[],
  after: PdfField[],
  links: Record<string, L>,
): { links: Record<string, L>; added: string[]; removed: string[] } {
  const old = new Map(before.map((f) => [f.id, f]));
  const kept: Record<string, L> = {};
  const added: string[] = [];
  for (const field of after) {
    const previous = old.get(field.id);
    if (previous && previous.kind === field.kind) {
      if (links[field.id]) kept[field.id] = links[field.id];
    } else {
      added.push(field.id);
    }
  }
  const now = new Set(after.map((f) => f.id));
  const removed = before.filter((f) => !now.has(f.id) && !f.drawn).map((f) => f.pdfName);
  // Drawn fields aren't in the file: they stay, with their links.
  for (const f of before) if (f.drawn && links[f.id]) kept[f.id] = links[f.id];
  return { links: kept, added, removed };
}
