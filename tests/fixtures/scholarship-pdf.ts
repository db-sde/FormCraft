import { PDFDocument, PDFName, PDFString, StandardFonts, type PDFPage } from "pdf-lib";

/**
 * Test PDFs for fillable PDFs (P3 spec 30), made here rather than kept
 * as files: the spec's 3-page scholarship application with 42 fields
 * (16, 18 and 8 by page), an XFA-only form, and a password-locked file.
 */

const PAGE: [number, number] = [595.28, 841.89];

type Ctx = { doc: PDFDocument; page: PDFPage; y: number };

async function label(ctx: Ctx, text: string) {
  const font = await ctx.doc.embedFont(StandardFonts.Helvetica);
  ctx.page.drawText(text, { x: 40, y: ctx.y + 6, size: 9, font });
}

function text(
  ctx: Ctx,
  name: string,
  options: {
    width?: number;
    tooltip?: string;
    comb?: number;
    date?: string;
    multiline?: boolean;
    height?: number;
  } = {},
) {
  const form = ctx.doc.getForm();
  const field = form.createTextField(name);
  if (options.comb) {
    field.setMaxLength(options.comb);
    field.enableCombing();
  }
  if (options.multiline) field.enableMultiline();
  field.addToPage(ctx.page, {
    x: 220,
    y: ctx.y,
    width: options.width ?? 300,
    height: options.height ?? 18,
  });
  if (options.tooltip)
    field.acroField.dict.set(PDFName.of("TU"), PDFString.of(options.tooltip));
  if (options.date) {
    field.acroField.dict.set(
      PDFName.of("AA"),
      ctx.doc.context.obj({
        F: { S: "JavaScript", JS: PDFString.of(`AFDate_FormatEx("${options.date}");`) },
      }),
    );
  }
  ctx.y -= (options.height ?? 18) + 12;
  return field;
}

function signature(ctx: Ctx, name: string) {
  const { doc, page } = ctx;
  const dict = doc.context.obj({
    FT: "Sig",
    T: PDFString.of(name),
    Type: "Annot",
    Subtype: "Widget",
    Rect: [220, ctx.y, 420, ctx.y + 50],
    F: 4,
    P: page.ref,
  });
  const ref = doc.context.register(dict);
  page.node.addAnnot(ref);
  doc.getForm().acroForm.addField(ref);
  ctx.y -= 62;
}

export async function scholarshipPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Scholarship application");
  const form = doc.getForm();

  // Page 1: 16 fields.
  let ctx: Ctx = { doc, page: doc.addPage(PAGE), y: 760 };
  await label(ctx, "1. Name of applicant");
  text(ctx, "applicant_name", { tooltip: "Name of applicant" });
  await label(ctx, "2. Date of birth");
  text(ctx, "date_of_birth", { date: "dd/mm/yyyy", width: 120 });
  await label(ctx, "3. Name of parent or guardian");
  text(ctx, "guardian_name");
  await label(ctx, "4. Address");
  text(ctx, "address", { width: 160 });
  await label(ctx, "5. PIN code");
  text(ctx, "pin_code", { comb: 6, width: 120 });
  await label(ctx, "6. Email");
  text(ctx, "email");
  await label(ctx, "7. Mobile number");
  text(ctx, "mobile");
  await label(ctx, "8. Course applied for");
  const course = form.createRadioGroup("course");
  ["B.Com", "B.Sc", "BBA"].forEach((option, i) =>
    course.addOptionToPage(option, ctx.page, {
      x: 220 + i * 60,
      y: ctx.y,
      width: 14,
      height: 14,
    }),
  );
  ctx.y -= 26;
  await label(ctx, "9. Needs hostel accommodation");
  form.createCheckBox("hostel_needed").addToPage(ctx.page, {
    x: 220,
    y: ctx.y,
    width: 14,
    height: 14,
  });
  ctx.y -= 26;
  await label(ctx, "10. Annual family income");
  text(ctx, "annual_income");
  for (const name of [
    "category",
    "religion",
    "aadhaar_last4",
    "bank_name",
    "ifsc",
    "account_no",
  ]) {
    await label(ctx, name);
    text(ctx, name);
  }

  // Page 2: 18 fields.
  ctx = { doc, page: doc.addPage(PAGE), y: 760 };
  await label(ctx, "School name");
  text(ctx, "school_name");
  await label(ctx, "Board");
  const board = form.createDropdown("board");
  board.addOptions(["CBSE", "ICSE", "State board", "Other"]);
  board.addToPage(ctx.page, { x: 220, y: ctx.y, width: 160, height: 18 });
  ctx.y -= 30;
  await label(ctx, "Marks (%)");
  text(ctx, "marks_percent");
  for (let i = 1; i <= 15; i += 1) {
    await label(ctx, `Subject ${i}`);
    text(ctx, `subject_${i}`, { height: 14 });
    ctx.y += 6;
  }

  // Page 3: 8 fields.
  ctx = { doc, page: doc.addPage(PAGE), y: 760 };
  await label(ctx, "Statement of purpose");
  text(ctx, "statement", { multiline: true, height: 60 });
  for (const name of [
    "referee_name",
    "referee_phone",
    "place",
    "declaration_date",
    "remarks",
  ]) {
    await label(ctx, name);
    text(
      ctx,
      name,
      name === "declaration_date" ? { date: "dd/mm/yyyy", width: 120 } : {},
    );
  }
  await label(ctx, "Agree to the terms");
  form.createCheckBox("agree_terms").addToPage(ctx.page, {
    x: 220,
    y: ctx.y,
    width: 14,
    height: 14,
  });
  ctx.y -= 26;
  await label(ctx, "Signature of applicant");
  signature(ctx, "applicant_signature");
  return doc.save();
}

/** A flat, scanned-like PDF: one page, no fields. */
export async function flatPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage(PAGE);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Name: ____________________", { x: 40, y: 760, size: 12, font });
  return doc.save();
}

/** An XFA-only form (Adobe LiveCycle): no AcroForm fields to fill. */
export async function xfaPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage(PAGE);
  doc.catalog.set(
    PDFName.of("AcroForm"),
    doc.context.obj({ Fields: [], XFA: PDFString.of("<xdp:xdp/>") }),
  );
  return doc.save();
}

/** A password-locked PDF (only its encryption entry matters here). */
export async function lockedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage(PAGE);
  doc.context.trailerInfo.Encrypt = doc.context.register(
    doc.context.obj({
      Filter: "Standard",
      V: 1,
      R: 2,
      O: PDFString.of("owner"),
      U: PDFString.of("user"),
      P: -4,
    }),
  );
  return doc.save({ useObjectStreams: false });
}
