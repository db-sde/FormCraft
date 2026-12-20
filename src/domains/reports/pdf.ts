import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { FontStack, hex } from "@/domains/documents/pdf";
import {
  durationText,
  type Bar,
  type ReportCard,
  type ReportData,
  type Shown,
} from "./aggregate";

/**
 * A results report as a PDF (P2 spec 9): the same header, key numbers
 * and cards as the page, on A4, one card per half page. Drawn with
 * pdf-lib on the server (Noto Sans, as documents are) rather than by a
 * headless browser, which the hosting can't run; DECISIONS.md, 15 Dec 2026.
 */

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 40;
const WIDTH = A4[0] - MARGIN * 2;
const HALF = (A4[1] - MARGIN * 2 - 70) / 2;
const MUTED = rgb(0.42, 0.4, 0.38);
const TRACK = rgb(0.95, 0.94, 0.92);
const LINE = rgb(0.86, 0.85, 0.83);

const nf = new Intl.NumberFormat("en-IN");

function valueText(s: Shown): string {
  return s.small ? "Fewer than 3" : `${nf.format(s.count ?? 0)} · ${s.percent ?? 0}%`;
}

class Draw {
  constructor(
    private fonts: FontStack,
    private ink: ReturnType<typeof rgb>,
  ) {}

  async text(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    weight: 400 | 700 = 400,
    color = this.ink,
  ) {
    let cursor = x;
    for (const run of await this.fonts.runs(text, weight)) {
      page.drawText(run.text, { x: cursor, y, size, font: run.font, color });
      cursor += run.font.widthOfTextAtSize(run.text, size);
    }
  }

  /** The text cut with "…" to fit. */
  async fit(text: string, width: number, size: number, weight: 400 | 700 = 400) {
    if ((await this.fonts.width(text, size, weight)) <= width) return text;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if ((await this.fonts.width(`${text.slice(0, mid)}…`, size, weight)) <= width)
        lo = mid;
      else hi = mid - 1;
    }
    return `${text.slice(0, lo)}…`;
  }

  async wrap(
    text: string,
    width: number,
    size: number,
    weight: 400 | 700,
    maxLines: number,
  ) {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if ((await this.fonts.width(next, size, weight)) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      const kept = lines.slice(0, maxLines);
      kept[maxLines - 1] = await this.fit(`${kept[maxLines - 1]} …`, width, size, weight);
      return kept;
    }
    return lines;
  }
}

async function bars(
  d: Draw,
  page: PDFPage,
  list: Bar[],
  top: number,
  bottom: number,
  accent: ReturnType<typeof rgb>,
): Promise<number> {
  let y = top;
  const labelW = 150;
  const valueW = 80;
  const trackW = WIDTH - labelW - valueW - 20;
  for (const bar of list) {
    if (y - 16 < bottom) {
      await d.text(
        page,
        `and ${list.length - list.indexOf(bar)} more`,
        MARGIN,
        y - 10,
        9,
        400,
        MUTED,
      );
      return y - 16;
    }
    const label = bar.places
      ? `${bar.label} (${bar.places.taken} of ${bar.places.max})`
      : bar.label;
    await d.text(page, await d.fit(label, labelW - 6, 9.5), MARGIN, y - 10, 9.5);
    page.drawRectangle({
      x: MARGIN + labelW,
      y: y - 12,
      width: trackW,
      height: 10,
      color: TRACK,
    });
    const w = bar.small ? 0 : (trackW * (bar.percent ?? 0)) / 100;
    if (w > 0)
      page.drawRectangle({
        x: MARGIN + labelW,
        y: y - 12,
        width: Math.max(w, 1.5),
        height: 10,
        color: accent,
      });
    await d.text(
      page,
      valueText(bar),
      MARGIN + labelW + trackW + 10,
      y - 10,
      9.5,
      400,
      bar.small ? MUTED : undefined,
    );
    y -= 17;
  }
  return y;
}

async function stats(
  d: Draw,
  page: PDFPage,
  items: [string | null, string][],
  y: number,
) {
  let x = MARGIN;
  for (const [big, small] of items) {
    await d.text(page, big ?? "—", x, y - 16, 15, 700);
    await d.text(page, small, x, y - 29, 9, 400, MUTED);
    x += 120;
  }
  return y - 40;
}

async function drawCard(
  d: Draw,
  page: PDFPage,
  card: ReportCard,
  top: number,
  accent: ReturnType<typeof rgb>,
) {
  const bottom = top - HALF + 14;
  page.drawLine({
    start: { x: MARGIN, y: top },
    end: { x: MARGIN + WIDTH, y: top },
    thickness: 0.6,
    color: LINE,
  });
  let y = top - 8;
  for (const line of await d.wrap(card.title, WIDTH, 12.5, 700, 2)) {
    y -= 16;
    await d.text(page, line, MARGIN, y, 12.5, 700);
  }
  y -= 8;
  if (card.kind === "bars" && card.multi) {
    await d.text(page, "People could pick more than one", MARGIN, y - 4, 9, 400, MUTED);
    y -= 14;
  }
  switch (card.kind) {
    case "bars":
      await bars(d, page, card.bars, y, bottom + 14, accent);
      break;
    case "rating":
      y = await stats(
        d,
        page,
        [[card.average === null ? null : String(card.average), "average"]],
        y,
      );
      await bars(d, page, card.bars, y, bottom + 14, accent);
      break;
    case "scale":
      if (card.nps) {
        y = await stats(
          d,
          page,
          [
            [String(card.nps.score), "NPS score"],
            [
              card.nps.promoters.small ? "<3" : `${card.nps.promoters.percent}%`,
              "promoters",
            ],
            [
              card.nps.passives.small ? "<3" : `${card.nps.passives.percent}%`,
              "passives",
            ],
            [
              card.nps.detractors.small ? "<3" : `${card.nps.detractors.percent}%`,
              "detractors",
            ],
          ],
          y,
        );
      } else {
        y = await stats(
          d,
          page,
          [[card.average === null ? null : String(card.average), "average"]],
          y,
        );
        await bars(d, page, card.bars, y, bottom + 14, accent);
      }
      break;
    case "stats":
      y = await stats(
        d,
        page,
        [
          [card.average, "average"],
          [card.median, "median"],
          [
            card.min !== null && card.max !== null ? `${card.min} to ${card.max}` : null,
            "range",
          ],
        ],
        y,
      );
      await bars(d, page, card.buckets, y, bottom + 14, accent);
      break;
    case "dates":
      await bars(d, page, card.bars, y, bottom + 14, accent);
      break;
    case "ranking":
      for (const [i, item] of card.items.entries()) {
        if (y - 16 < bottom + 14) break;
        await d.text(
          page,
          await d.fit(`${i + 1}. ${item.label}`, WIDTH - 130, 10),
          MARGIN,
          y - 10,
          10,
        );
        await d.text(
          page,
          item.averageRank === null ? "—" : `average place ${item.averageRank}`,
          MARGIN + WIDTH - 120,
          y - 10,
          9.5,
          400,
          MUTED,
        );
        y -= 16;
      }
      break;
    case "matrix":
      for (const row of card.rows) {
        if (y - 30 < bottom + 14) break;
        await d.text(page, await d.fit(row.label, WIDTH, 10), MARGIN, y - 10, 10);
        await d.text(
          page,
          await d.fit(
            row.cells.map((c, i) => `${card.columns[i]} ${valueText(c)}`).join(" · "),
            WIDTH,
            8.5,
          ),
          MARGIN,
          y - 23,
          8.5,
          400,
          MUTED,
        );
        y -= 30;
      }
      break;
    case "text":
      if (card.countOnly) {
        y -= 13;
        await d.text(
          page,
          "The answers aren't shown in this report.",
          MARGIN,
          y,
          10,
          400,
          MUTED,
        );
      }
      for (const answer of card.answers) {
        const lines = await d.wrap(answer.text, WIDTH - 12, 10, 400, 3);
        if (y - lines.length * 13 - 6 < bottom + 14) break;
        page.drawLine({
          start: { x: MARGIN, y: y - 2 },
          end: { x: MARGIN, y: y - lines.length * 13 - 2 },
          thickness: 2,
          color: LINE,
        });
        for (const line of lines) {
          y -= 13;
          await d.text(page, line, MARGIN + 10, y, 10);
        }
        y -= 6;
      }
      break;
  }
  await d.text(
    page,
    `${nf.format(card.answered)} answered · ${nf.format(card.skipped)} skipped`,
    MARGIN,
    bottom,
    8.5,
    400,
    MUTED,
  );
}

export async function renderReportPdf(input: {
  title: string;
  subtitle: string;
  data: ReportData;
  accent: string;
  text: string;
  producer: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(input.title);
  doc.setProducer(input.producer);
  doc.setCreator(input.producer);
  const fonts = new FontStack(doc);
  const d = new Draw(fonts, hex(input.text));
  const accent = hex(input.accent);

  const header = async (page: PDFPage) => {
    let y = A4[1] - MARGIN;
    for (const line of await d.wrap(input.title, WIDTH, 16, 700, 2)) {
      y -= 18;
      await d.text(page, line, MARGIN, y, 16, 700);
    }
    await d.text(
      page,
      await d.fit(input.subtitle, WIDTH, 9.5),
      MARGIN,
      y - 15,
      9.5,
      400,
      MUTED,
    );
    return y - 28;
  };

  let page = doc.addPage(A4);
  let y = await header(page);
  const { data } = input;
  if (data.notEnough) {
    await d.text(page, "Not enough responses for this filter.", MARGIN, y - 20, 12);
    return doc.save();
  }
  const kpis: [string, string][] = [[nf.format(data.total), "responses"]];
  if (data.completionRate !== null)
    kpis.push([`${data.completionRate}%`, "finished the form"]);
  const time = durationText(data.avgSeconds);
  if (time) kpis.push([time, "average time"]);
  for (const p of data.payments ?? [])
    kpis.push([`${nf.format(p.amount / 100)} ${p.currency.toUpperCase()}`, "paid"]);
  y = await stats(d, page, kpis, y);
  y -= 6;

  let slot = 0;
  for (const card of data.cards) {
    if (slot === 2 || y - HALF < 12) {
      page = doc.addPage(A4);
      y = A4[1] - MARGIN;
      slot = 0;
    }
    await drawCard(d, page, card, y, accent);
    y -= HALF;
    slot += 1;
  }
  return doc.save();
}
