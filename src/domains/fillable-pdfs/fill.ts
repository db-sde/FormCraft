import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
  rgb,
  type PDFRef,
  type PDFDocument,
  type PDFField as LibField,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { FILL_SUBSETS, FontStack } from "@/domains/documents/pdf";
import {
  answerKey,
  combChars,
  formatPdfDate,
  isChecked,
  pickOption,
  singleLine,
  titleFor,
  type PdfField,
  type PdfLinks,
  type PdfTemplateSettings,
  type MetaSource,
  type Rect,
} from "./fields";
import { loadPdf } from "./read";

/**
 * Fills an uploaded PDF for one response (P3 spec 30). Text is drawn by
 * Haikuform in embedded, subset Noto Sans (plus Devanagari, Tamil and
 * Bengali when an answer needs them), so it looks the same in every
 * viewer: auto size starts at 10 pt and shrinks to 6 pt, then the text
 * is cut with "..." and the log says so. Checkboxes and radio buttons use
 * the PDF's own on/off pictures. Flattened (the default), the output has
 * no fields left; kept editable, built-in text fields hold the answers.
 * Scripts and launch actions are removed from the output.
 */

/** What an answer gives a field (spec 29's tag value). */
export type FillValue = {
  text: string;
  truthy: boolean;
  items?: string[];
  date?: string;
  images?: { src: string; alt: string }[];
};

export type FillInput = {
  fields: PdfField[];
  links: PdfLinks;
  settings: Pick<PdfTemplateSettings, "flatten">;
  answers: Map<string, FillValue>;
  meta: Record<MetaSource, FillValue>;
};

const INK = rgb(0.05, 0.05, 0.08);
const PAD = 2;
const AUTO_START = 10;
const AUTO_MIN = 6;

type Fitted = { lines: string[]; size: number; cut: boolean };

/**
 * Removes a field and its boxes. pdf-lib's own removeField needs every
 * box to have a picture, which a signature field often hasn't.
 */
function dropField(doc: PDFDocument, field: LibField) {
  const form = doc.getForm();
  const refs = new Set<PDFRef>([field.ref]);
  for (const widget of field.acroField.getWidgets()) {
    const ref = doc.context.getObjectRef(widget.dict);
    if (ref) refs.add(ref);
  }
  for (const page of doc.getPages()) for (const ref of refs) page.node.removeAnnot(ref);
  try {
    form.acroForm.removeField(field.acroField);
  } catch {
    // Already gone with its parent.
  }
  for (const ref of refs) doc.context.delete(ref);
}

/** Removes scripts that would run when the filled PDF is opened. */
function stripActions(doc: PDFDocument) {
  const catalog = doc.catalog;
  catalog.delete(PDFName.of("OpenAction"));
  catalog.delete(PDFName.of("AA"));
  const names = catalog.lookup(PDFName.of("Names"));
  if (names instanceof PDFDict) names.delete(PDFName.of("JavaScript"));
  const dangerous = (action: unknown) => {
    if (!(action instanceof PDFDict)) return false;
    const kind = action.lookup(PDFName.of("S"));
    return (
      kind instanceof PDFName &&
      ["JavaScript", "Launch", "ImportData", "SubmitForm", "ResetForm"].includes(
        kind.decodeText(),
      )
    );
  };
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of("AA"));
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = 0; i < annots.size(); i += 1) {
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      annot.delete(PDFName.of("AA"));
      if (dangerous(annot.lookup(PDFName.of("A")))) annot.delete(PDFName.of("A"));
    }
  }
  const acro = catalog.lookup(PDFName.of("AcroForm"));
  if (acro instanceof PDFDict) {
    const fields = acro.lookup(PDFName.of("Fields"));
    const walk = (arr: unknown) => {
      if (!(arr instanceof PDFArray)) return;
      for (let i = 0; i < arr.size(); i += 1) {
        const f = arr.lookup(i);
        if (!(f instanceof PDFDict)) continue;
        f.delete(PDFName.of("AA"));
        walk(f.lookup(PDFName.of("Kids")));
      }
    };
    walk(fields);
  }
}

class Painter {
  constructor(private fonts: FontStack) {}

  async width(text: string, size: number) {
    return this.fonts.width(text, size, 400);
  }

  /** Words wrapped to a width (a word longer than the line is split). */
  async wrap(text: string, size: number, width: number): Promise<string[]> {
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if ((await this.width(next, size)) <= width || !line) {
          line = next;
        } else {
          lines.push(line);
          line = word;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  async cut(text: string, size: number, width: number): Promise<string> {
    const chars = [...text];
    while (
      chars.length &&
      (await this.width(`${chars.join("").trimEnd()}...`, size)) > width
    )
      chars.pop();
    return `${chars.join("").trimEnd()}...`;
  }

  /** The largest size that fits, from 10 pt down to 6 pt, else cut. */
  async fit(
    text: string,
    rect: Rect,
    fixed: number | "auto",
    multiline: boolean,
  ): Promise<Fitted> {
    const width = Math.max(1, rect[2] - PAD * 2);
    const height = Math.max(1, rect[3] - PAD);
    const sizes =
      fixed === "auto"
        ? Array.from(
            { length: (AUTO_START - AUTO_MIN) * 2 + 1 },
            (_, i) => AUTO_START - i / 2,
          )
        : [fixed];
    for (const size of sizes) {
      if (!multiline) {
        if (size > height && size > AUTO_MIN && fixed === "auto") continue;
        if ((await this.width(text, size)) <= width)
          return { lines: [text], size, cut: false };
        continue;
      }
      const lines = await this.wrap(text, size, width);
      if (
        lines.length * size * 1.15 <= height ||
        (lines.length === 1 && fixed !== "auto")
      ) {
        const widest = await Promise.all(lines.map((l) => this.width(l, size)));
        if (widest.every((w) => w <= width)) return { lines, size, cut: false };
      }
    }
    const size = sizes[sizes.length - 1];
    if (!multiline)
      return { lines: [await this.cut(text, size, width)], size, cut: true };
    const lines = await this.wrap(text, size, width);
    const room = Math.max(1, Math.floor(height / (size * 1.15)));
    const kept = lines.slice(0, room);
    kept[kept.length - 1] = await this.cut(lines.slice(room - 1).join(" "), size, width);
    return { lines: kept, size, cut: true };
  }

  async draw(
    page: PDFPage,
    rect: Rect,
    fitted: Fitted,
    align: "left" | "center" | "right",
    multiline: boolean,
  ) {
    const [x, y, w, h] = rect;
    const { size } = fitted;
    const lead = size * 1.15;
    // One line sits in the middle of its box; several start at the top.
    let baseline = multiline
      ? y + h - PAD / 2 - size * 0.95
      : y + (h - size) / 2 + size * 0.22;
    for (const line of fitted.lines) {
      const lineWidth = await this.width(line, size);
      let cursor =
        align === "center"
          ? x + (w - lineWidth) / 2
          : align === "right"
            ? x + w - PAD - lineWidth
            : x + PAD;
      for (const run of await this.fonts.runs(line, 400)) {
        page.drawText(run.text, {
          x: cursor,
          y: baseline,
          size,
          font: run.font,
          color: INK,
        });
        cursor += run.font.widthOfTextAtSize(run.text, size);
      }
      baseline -= lead;
    }
  }

  /** One character per box, centred in each. */
  async comb(
    page: PDFPage,
    rect: Rect,
    cells: number,
    text: string,
    fixed: number | "auto",
  ) {
    const [x, y, w, h] = rect;
    const cell = w / cells;
    const chars = combChars(text, cells);
    let size = fixed === "auto" ? Math.min(AUTO_START + 2, h * 0.7) : fixed;
    for (const ch of chars) {
      while (size > AUTO_MIN && (await this.width(ch, size)) > cell - 1) size -= 0.5;
    }
    for (let i = 0; i < chars.length; i += 1) {
      const cw = await this.width(chars[i], size);
      const runs = await this.fonts.runs(chars[i], 400);
      let cursor = x + cell * i + (cell - cw) / 2;
      for (const run of runs) {
        page.drawText(run.text, {
          x: cursor,
          y: y + (h - size) / 2 + size * 0.22,
          size,
          font: run.font,
          color: INK,
        });
        cursor += run.font.widthOfTextAtSize(run.text, size);
      }
    }
    return chars.length < [...text.replace(/\s+/g, "")].length;
  }
}

function tick(page: PDFPage, rect: Rect) {
  const [x, y, w, h] = rect;
  const s = Math.min(w, h);
  const ox = x + (w - s) / 2;
  const oy = y + (h - s) / 2;
  const thickness = Math.max(0.8, s / 10);
  page.drawLine({
    start: { x: ox + s * 0.18, y: oy + s * 0.5 },
    end: { x: ox + s * 0.42, y: oy + s * 0.24 },
    thickness,
    color: INK,
  });
  page.drawLine({
    start: { x: ox + s * 0.42, y: oy + s * 0.24 },
    end: { x: ox + s * 0.84, y: oy + s * 0.8 },
    thickness,
    color: INK,
  });
}

async function drawImage(doc: PDFDocument, page: PDFPage, rect: Rect, src: string) {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(src);
  if (!m) return false;
  const bytes = Buffer.from(m[2], "base64");
  const image = m[1] === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const [x, y, w, h] = rect;
  const scale = Math.min((w - PAD * 2) / image.width, (h - PAD * 2) / image.height);
  const iw = image.width * scale;
  const ih = image.height * scale;
  page.drawImage(image, {
    x: x + (w - iw) / 2,
    y: y + (h - ih) / 2,
    width: iw,
    height: ih,
  });
  return true;
}

/** The text a link gives its field, before fitting. */
function valueFor(field: PdfField, input: FillInput): FillValue | null {
  const link = input.links[field.id];
  if (!link) return null;
  const source = link.source;
  let value: FillValue | null = null;
  if (source.kind === "question")
    value = input.answers.get(answerKey(source.questionId, source.part)) ?? null;
  else if (source.kind === "meta") value = input.meta[source.key];
  else if (source.kind === "fixed")
    value = { text: source.text, truthy: source.text.trim() !== "" };
  if (!value) return null;
  let text = value.text;
  if (field.kind === "date" || field.dateFormat) {
    if (value.date) text = formatPdfDate(value.date, field.dateFormat);
  } else if (
    field.kind === "text" &&
    value.date &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date)
  ) {
    // A date answer in a plain text box: DD/MM/YYYY, as on Indian forms.
    text = formatPdfDate(value.date);
  }
  if (!field.multiline) text = singleLine(text);
  if (link.caps) text = text.toLocaleUpperCase();
  return { ...value, text };
}

export type FillResult = { bytes: Uint8Array; log: string[]; pages: number };

export async function fillPdf(
  original: Uint8Array,
  input: FillInput,
): Promise<FillResult> {
  const doc = await loadPdf(original);
  doc.registerFontkit(fontkit);
  const fonts = new FontStack(doc, FILL_SUBSETS);
  const painter = new Painter(fonts);
  const pages = doc.getPages();
  const form = doc.getForm();
  const log: string[] = [];
  const flatten = input.settings.flatten;

  const byName = new Map<string, LibField>();
  for (const f of form.getFields()) byName.set(f.getName(), f);
  const remove: LibField[] = [];

  for (const field of input.fields) {
    const link = input.links[field.id];
    if (!link || link.source.kind === "empty") continue;
    const value = valueFor(field, input);
    const page = pages[field.page];
    if (!page) continue;
    const title = titleFor(field);
    const where = `page ${field.page + 1}`;
    const lib = field.drawn ? undefined : byName.get(field.pdfName);

    if (field.kind === "checkbox") {
      const on = value ? isChecked(link, value) : false;
      if (lib instanceof PDFCheckBox) {
        if (on) lib.check();
        else lib.uncheck();
      } else if (on) {
        tick(page, field.rect);
      }
      continue;
    }

    if (field.kind === "radio" || field.kind === "dropdown" || field.kind === "list") {
      if (!value || !value.text.trim()) continue;
      const option = pickOption(link, field.options ?? [], value);
      if (!option) {
        log.push(
          `No PDF option for '${value.items?.join(", ") || value.text}' in ${title}`,
        );
        continue;
      }
      if (lib instanceof PDFRadioGroup) {
        lib.select(option);
      } else if (lib instanceof PDFDropdown || lib instanceof PDFOptionList) {
        if (flatten) {
          const fitted = await painter.fit(option, field.rect, link.fontSize, false);
          await painter.draw(page, field.rect, fitted, link.align, false);
          remove.push(lib);
        } else {
          lib.select(option);
          lib.defaultUpdateAppearances(await fontFor(fonts, option));
        }
      }
      continue;
    }

    if (field.kind === "signature") {
      const src = value?.images?.[0]?.src;
      if (src && !(await drawImage(doc, page, field.rect, src)))
        log.push(`The signature for ${title} isn't a PNG or JPEG, so it was left out`);
      if (lib instanceof PDFSignature) remove.push(lib);
      continue;
    }

    // Text and date fields.
    const text = value?.text ?? "";
    if (lib instanceof PDFTextField && !flatten) {
      if (lib.getMaxLength() && text.length > lib.getMaxLength()!) lib.removeMaxLength();
      lib.setText(text);
      const fitted = text
        ? await painter.fit(text, field.rect, link.fontSize, !!field.multiline)
        : null;
      if (fitted) lib.setFontSize(fitted.size);
      lib.setAlignment(link.align === "center" ? 1 : link.align === "right" ? 2 : 0);
      lib.defaultUpdateAppearances(await fontFor(fonts, text));
      if (fitted?.cut) log.push(`${title} didn't fit in its box on ${where}`);
      continue;
    }
    if (lib) remove.push(lib);
    if (!text) continue;
    if (field.combCells) {
      if (await painter.comb(page, field.rect, field.combCells, text, link.fontSize))
        log.push(
          `${title} had more characters than its ${field.combCells} boxes on ${where}`,
        );
      continue;
    }
    const fitted = await painter.fit(text, field.rect, link.fontSize, !!field.multiline);
    await painter.draw(page, field.rect, fitted, link.align, !!field.multiline);
    if (fitted.cut) log.push(`${title} didn't fit in its box on ${where}`);
  }

  for (const lib of remove) dropField(doc, lib);
  if (flatten) {
    // A field with no picture of its own shows nothing: it just goes.
    for (const lib of form.getFields()) {
      const pictured = lib.acroField.getWidgets().every((w) => {
        const ap = w.dict.lookup(PDFName.of("AP"));
        return ap instanceof PDFDict && ap.has(PDFName.of("N"));
      });
      if (!pictured) dropField(doc, lib);
    }
    // The PDF's own pictures for the boxes left (ticks, radio dots).
    form.flatten({ updateFieldAppearances: false });
  }
  stripActions(doc);
  const bytes = await doc.save();
  return { bytes, log, pages: pages.length };
}

/** The font an editable field's appearance is drawn with. */
async function fontFor(fonts: FontStack, text: string): Promise<PDFFont> {
  const runs = await fonts.runs(text || " ", 400);
  // The script with the most characters wins (one font per field).
  let best = runs[0];
  for (const run of runs) if (run.text.length > best.text.length) best = run;
  return best.font;
}
