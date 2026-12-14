import { neutralizeFormulaInjection } from "@/domains/exports/csv";

const DEFAULT_SHEETS_API_BASE = "https://sheets.googleapis.com";

export class SheetsApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SheetsApiError";
  }
}

/** Appends one row to the end of a spreadsheet's first sheet via the
 * Sheets API `values.append` endpoint (USER_ENTERED so Google parses
 * dates/numbers the same way typing them in by hand would, matching
 * what a creator expects to see). Because USER_ENTERED also *evaluates*
 * anything that looks like a formula, every cell is passed through
 * neutralizeFormulaInjection first — respondents control these values. `apiBase` is overridable so this can
 * be exercised against a local fake server for live verification
 * without a real Google Cloud project (see DECISIONS.md). */
export async function appendRowToSheet(
  accessToken: string,
  spreadsheetId: string,
  values: string[],
  apiBase = DEFAULT_SHEETS_API_BASE,
  /** Column names, written first when the sheet is empty (QA FC15-52). */
  header?: string[],
): Promise<string | null> {
  const url = `${apiBase}/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  if (header && (await sheetIsEmpty(accessToken, spreadsheetId, apiBase))) {
    await appendValues(url, accessToken, header);
  }
  return appendValues(url, accessToken, values);
}

/** Writes over a row added earlier (an edited response, P2 spec 6), at
 * the range Sheets reported when it was added. */
export async function updateSheetRow(
  accessToken: string,
  spreadsheetId: string,
  range: string,
  values: string[],
  apiBase = DEFAULT_SHEETS_API_BASE,
): Promise<void> {
  const url = `${apiBase}/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ range, values: [values.map(neutralizeFormulaInjection)] }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new SheetsApiError(
      `Sheets API update failed: HTTP ${res.status} ${text}`,
      res.status,
    );
  }
}

/** Whether the first row has nothing in it. Unknown (the read failed)
 * counts as not empty: a missing header is better than a doubled one. */
async function sheetIsEmpty(
  accessToken: string,
  spreadsheetId: string,
  apiBase: string,
): Promise<boolean> {
  try {
    const res = await fetch(
      `${apiBase}/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/A1:Z1`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) return false;
    const body = (await res.json()) as { values?: unknown[][] };
    return !body.values || body.values.length === 0 || body.values[0].length === 0;
  } catch {
    return false;
  }
}

/** Returns the range the row went to ("Sheet1!A5:K5"), when Sheets says. */
async function appendValues(
  url: string,
  accessToken: string,
  values: string[],
): Promise<string | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values: [values.map(neutralizeFormulaInjection)] }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new SheetsApiError(
      `Sheets API append failed: HTTP ${res.status} ${text}`,
      res.status,
    );
  }
  const body = (await res.json().catch(() => null)) as {
    updates?: { updatedRange?: unknown };
  } | null;
  const range = body?.updates?.updatedRange;
  return typeof range === "string" && range.length <= 200 ? range : null;
}
