import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import { createQuestion } from "@/domains/forms/builder";
import { walkForm } from "@/domains/logic/walk";
import { validateAnswer } from "@/domains/logic/validate-answer";
import { toValue } from "@/domains/logic/expressions";
import { formatAnswerValue } from "@/domains/responses/format";
import { prefillValue } from "@/domains/forms/prefill";
import { supportsDefault } from "@/domains/forms/defaults";
import { withFreshIds } from "@/domains/forms/fresh-ids";
import { buildWebhookPayload } from "@/domains/webhooks/payload";
import { resolveSource, sourceOptions } from "@/domains/connectors/mapping";
import { buildCrossTab } from "@/domains/responses/crosstab";
import { questionKind } from "@/components/builder/logic/logic-ui";
import {
  applyPlaceOverrides,
  clearDependents,
  csvCell,
  GEONAMES_CREDIT,
  isChoicePick,
  listCounts,
  listToCsv,
  matchesSearch,
  MAX_LIST_ROWS,
  outgoingAnswer,
  parentPathFor,
  parseList,
  pickShapeError,
  placesLevelNames,
  previewTree,
  showsSearch,
  topPicks,
  withDependentRequired,
} from "@/domains/choice-lists/model";
import {
  chainQuestions,
  levelTags,
  parentCandidates,
  withDependent,
} from "@/domains/choice-lists/builder";
import {
  parseAdmin1,
  parseCities,
  parseCountries,
  tidyPlaces,
  unzipSingle,
} from "@/domains/choice-lists/geonames";
import { itemsFromTable } from "@/domains/choice-lists/sheet-rows";

/**
 * Dependent dropdowns (P3 spec 57): Country → State → City from GeoNames,
 * and a workspace's own lists (product → model).
 */

const make = (order: number) => createQuestion("dropdown", order);

function placesForm(extra: Partial<FormSchemaV1> = {}): FormSchemaV1 {
  const [country, state, city] = chainQuestions({ source: "places", levels: 3 }, make, 0);
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Where do you live?" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      { ...country, id: "country", required: true },
      {
        ...state,
        id: "state",
        required: true,
        settings: {
          ...(state as Extract<QuestionV1, { type: "dropdown" }>).settings,
          dependent: { source: "places", level: 2, parentQuestionId: "country" },
        },
      },
      {
        ...city,
        id: "city",
        required: true,
        settings: {
          ...(city as Extract<QuestionV1, { type: "dropdown" }>).settings,
          dependent: { source: "places", level: 3, parentQuestionId: "state" },
        },
      },
    ],
    logic: [],
    ...extra,
  });
}

const india = { value: "IN", label: "India" };
const maharashtra = { value: "IN.16", label: "Maharashtra" };
const pune = { value: "1259229", label: "Pune" };

describe("adding a chain", () => {
  it("makes linked Country, State and City questions (acceptance 1)", () => {
    const qs = chainQuestions({ source: "places", levels: 3 }, make, 0);
    expect(qs.map((q) => q.label)).toEqual(["Country", "State", "City"]);
    const deps = qs.map((q) => (q.type === "dropdown" ? q.settings.dependent : null));
    expect(deps.map((d) => d?.level)).toEqual([1, 2, 3]);
    expect(deps[1]?.parentQuestionId).toBe(qs[0].id);
    expect(deps[2]?.parentQuestionId).toBe(qs[1].id);
    expect(deps[0]?.places?.cities).toBe(15000);
    // Valid as a form, with no analyzer errors.
    const schema = parseFormSchema({
      schemaVersion: 1,
      meta: { title: "x" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: qs,
      logic: [],
    });
    expect(analyzeLogic(schema).filter((i) => i.code.startsWith("dependent"))).toEqual(
      [],
    );
    expect([...levelTags(schema).values()]).toEqual(["level 1", "level 2", "level 3"]);
  });

  it("names a list's questions after its levels", () => {
    const qs = chainQuestions(
      {
        source: "list",
        listId: "8b4f9c1e-1111-4a5b-9c3d-123456789abc",
        levels: ["Product", "Model"],
      },
      make,
      0,
    );
    expect(qs.map((q) => q.label)).toEqual(["Product", "Model"]);
  });

  it("only offers a parent one level up in the same source", () => {
    const schema = placesForm();
    const city = schema.questions.find((q) => q.id === "city")!;
    const dep = city.type === "dropdown" ? city.settings.dependent! : null;
    expect(parentCandidates(schema, city, dep!).map((q) => q.id)).toEqual(["state"]);
  });

  it("a plain dropdown needs options; a dependent one doesn't", () => {
    const plain = { ...make(0), settings: { options: [] } };
    expect(() =>
      parseFormSchema({
        schemaVersion: 1,
        meta: { title: "x" },
        theme: {},
        endings: [{ id: "end", title: "Thanks", isDefault: true }],
        questions: [plain],
        logic: [],
      }),
    ).toThrow();
    const q = make(0);
    if (q.type !== "dropdown") throw new Error();
    const back = withDependent(
      withDependent(q, { source: "places", level: 1 }) as typeof q,
      null,
    );
    expect(back.type === "dropdown" && back.settings.options.length).toBeGreaterThan(0);
  });
});

describe("the analyzer", () => {
  it("flags a level before its parent, a reused level and a wrong parent", () => {
    const schema = placesForm();
    const swapped = {
      ...schema,
      questions: schema.questions.map((q) => (q.id === "city" ? { ...q, order: -1 } : q)),
    };
    expect(analyzeLogic(swapped).map((i) => i.code)).toContain("dependent_parent_after");

    const listId = "8b4f9c1e-1111-4a5b-9c3d-123456789abc";
    const twice = {
      ...schema,
      questions: [
        ...schema.questions,
        ...chainQuestions({ source: "list", listId, levels: ["A", "B"] }, make, 10),
        ...chainQuestions({ source: "list", listId, levels: ["A", "B"] }, make, 20),
      ],
    };
    expect(analyzeLogic(twice).map((i) => i.code)).toContain("dependent_level_taken");

    const wrong = {
      ...schema,
      questions: schema.questions.map((q) =>
        q.id === "city" && q.type === "dropdown"
          ? {
              ...q,
              settings: {
                ...q.settings,
                dependent: {
                  source: "places" as const,
                  level: 3,
                  parentQuestionId: "country",
                },
              },
            }
          : q,
      ),
    };
    expect(analyzeLogic(wrong).map((i) => i.code)).toContain("dependent_parent_level");
  });
});

describe("respondents", () => {
  it("search matches the start of any word and ignores accents", () => {
    expect(matchesSearch("Pune", "pun")).toBe(true);
    expect(matchesSearch("Pimpri-Chinchwad", "chinch")).toBe(true);
    expect(matchesSearch("Thāne", "than")).toBe(true);
    expect(matchesSearch("Pune", "une")).toBe(false);
    const dep = { source: "places" as const, level: 3 };
    expect(showsSearch(dep, 15)).toBe(false);
    expect(showsSearch(dep, 16)).toBe(true);
    expect(showsSearch({ ...dep, searchable: "never" }, 400)).toBe(false);
  });

  it("changing the state clears the city (acceptance 2)", () => {
    const schema = placesForm();
    const before = { country: india, state: maharashtra, city: pune };
    const after = { ...before, state: { value: "IN.07", label: "Delhi" } };
    const { answers, cleared } = clearDependents(schema, after, "state", maharashtra);
    expect(cleared).toEqual(["city"]);
    expect(answers.city).toBeNull();
    // The same pick again clears nothing.
    expect(clearDependents(schema, before, "state", { ...maharashtra }).cleared).toEqual(
      [],
    );
    // Changing the country clears both below.
    expect(
      clearDependents(
        schema,
        { ...before, country: { value: "US", label: "United States" } },
        "country",
        india,
      ).cleared,
    ).toEqual(["state", "city"]);
  });

  it("a level is waived while the level above has no pick", () => {
    const schema = placesForm();
    const city = schema.questions.find((q) => q.id === "city")!;
    expect(withDependentRequired(schema, city, {}).required).toBe(false);
    expect(withDependentRequired(schema, city, { state: maharashtra }).required).toBe(
      true,
    );
    expect(parentPathFor(schema, "city", { country: india, state: maharashtra })).toEqual(
      ["IN", "IN.16"],
    );
    expect(parentPathFor(schema, "city", { country: india })).toBeNull();
  });

  it("HF-118: a level with nothing under the pick above may be left blank", () => {
    const schema = placesForm();
    const city = schema.questions.find((q) => q.id === "city")!;
    const answers = { state: maharashtra };
    expect(withDependentRequired(schema, city, answers, new Set()).required).toBe(true);
    expect(withDependentRequired(schema, city, answers, new Set(["city"])).required).toBe(
      false,
    );
  });

  it("hides a level under a typed-in answer that takes no text, and under a hidden parent", () => {
    const schema = placesForm();
    const typed = {
      country: india,
      state: { value: "Goa-ish", label: "Goa-ish", notListed: true },
    };
    const walk = walkForm(compileFormSchema(schema), typed);
    expect(walk.visitedQuestionIds).toEqual(["country", "state"]);
    const full = walkForm(compileFormSchema(schema), {
      country: india,
      state: maharashtra,
      city: pune,
    });
    expect(full.visitedQuestionIds).toEqual(["country", "state", "city"]);
  });

  it("answers are {value, label} picks; logic and piping read the label", () => {
    const schema = placesForm();
    const state = schema.questions.find((q) => q.id === "state")!;
    const dep = state.type === "dropdown" ? state.settings.dependent! : null;
    expect(isChoicePick(maharashtra)).toBe(true);
    expect(isChoicePick({ value: "x" })).toBe(false);
    expect(pickShapeError(maharashtra, dep!)).toBeNull();
    expect(pickShapeError("IN.16", dep!)).not.toBeNull();
    // "Not listed" only when the level allows it, at most 200 characters.
    expect(
      pickShapeError({ value: "x", label: "x", notListed: true }, dep!),
    ).not.toBeNull();
    const open = { ...dep!, notListed: true };
    expect(pickShapeError({ value: "x", label: "x", notListed: true }, open)).toBeNull();
    expect(
      pickShapeError(
        { value: "x".repeat(201), label: "x".repeat(201), notListed: true },
        open,
      ),
    ).not.toBeNull();
    expect(validateAnswer(state, maharashtra).ok).toBe(true);
    expect(toValue(maharashtra)).toBe("Maharashtra");
    expect(formatAnswerValue(state, maharashtra)).toBe("Maharashtra");
    expect(questionKind(state)).toBe("text");
  });

  it("prefills by value; the dropdown fixes the label once choices load", () => {
    const state = placesForm().questions.find((q) => q.id === "state")!;
    expect(prefillValue(state, "IN.16")).toEqual({ value: "IN.16", label: "IN.16" });
    expect(supportsDefault(state)).toBe(false);
  });

  it("Places names, renames and hides", () => {
    expect(placesLevelNames({ regionLabel: "Province" })).toEqual([
      "Country",
      "Province",
      "City",
    ]);
    expect(
      applyPlaceOverrides([maharashtra, { value: "IN.07", label: "Delhi" }], {
        hidden: ["IN.07"],
        renamed: { "IN.16": "Maharashtra State" },
      }),
    ).toEqual([{ value: "IN.16", label: "Maharashtra State" }]);
    expect(GEONAMES_CREDIT).toBe("Places data © GeoNames, CC BY 4.0");
  });

  it("fresh ids keep each level linked to the one above", () => {
    const { schema } = withFreshIds(placesForm());
    const [country, state, city] = schema.questions;
    const dep = (q: QuestionV1) => (q.type === "dropdown" ? q.settings.dependent : null);
    expect(country.id).not.toBe("country");
    expect(dep(state)?.parentQuestionId).toBe(country.id);
    expect(dep(city)?.parentQuestionId).toBe(state.id);
  });
});

describe("the owner's own lists", () => {
  const bikes = [
    "Bikes, Kestrel MX 7",
    "Bikes, Kestrel MX 9",
    "Bikes, Osprey 3",
    "Bikes, Kestrel MX 7",
    "Scooters, Wren 1",
    "Scooters, Wren 2",
    "Helmets\tShell S\tExtra",
  ].join("\n");

  it("previews counts and problems (acceptance 4)", () => {
    const parsed = parseList(bikes, ["Product", "Model"], "paste");
    expect(parsed.error).toBeNull();
    expect(listCounts(parsed.items, ["Product", "Model"])).toBe("2 products · 5 models");
    expect(parsed.problems).toEqual([
      "'Kestrel MX 7' appears twice under Bikes. The second was skipped.",
      "Row 7 has 3 values but this list has 2 levels.",
    ]);
    expect(parsed.skipped).toBe(2);
    const tree = previewTree(parsed.items, 2);
    expect(tree[0]).toEqual({
      label: "Bikes",
      count: 3,
      first: ["Kestrel MX 7", "Kestrel MX 9"],
      more: 1,
    });
  });

  it("3 products with 21 models", () => {
    const rows = ["Bikes", "Scooters", "Helmets"].flatMap((p) =>
      Array.from({ length: 7 }, (_, i) => `${p}, ${p.slice(0, 3)} ${i + 1}`),
    );
    const parsed = parseList(rows.join("\n"), ["Product", "Model"], "paste");
    expect(listCounts(parsed.items, ["Product", "Model"])).toBe("3 products · 21 models");
  });

  it("HF-118: reports rows with no parent, matches parents without case, names empty parents", () => {
    const rows = [
      "Department, Team",
      "Sales, North",
      "sales, South",
      ", Orphans",
      "Ops",
    ].join("\n");
    const parsed = parseList(rows, ["Department", "Team"], "paste");
    expect(parsed.error).toBeNull();
    const departments = parsed.items.filter((i) => i.level === 1).map((i) => i.label);
    expect(departments).toContain("Sales");
    expect(departments).not.toContain("sales");
    const teams = parsed.items.filter((i) => i.level === 2);
    expect(teams.map((t) => t.parentPath[0])).toEqual(["Sales", "Sales"]);
    expect(parsed.problems).toContain("Row 4: no department, skipped.");
    expect(parsed.problems).toContain("Ops has no teams.");
    expect(listCounts(parsed.items, ["Department", "Team"])).toMatch(/2 teams$/);
  });

  it("reads a CSV with a header and value columns", () => {
    const csv =
      'Product,Model,Model value\r\nBikes,"Kestrel, MX 7",KMX7\r\nBikes,Osprey,\r\n';
    const parsed = parseList(csv, ["Product", "Model"], "csv");
    expect(parsed.error).toBeNull();
    const models = parsed.items.filter((i) => i.level === 2);
    expect(models.map((m) => [m.label, m.value])).toEqual([
      ["Kestrel, MX 7", "KMX7"],
      ["Osprey", "Osprey"],
    ]);
  });

  it("refuses more than 50,000 rows (acceptance 5)", () => {
    const rows = Array.from({ length: MAX_LIST_ROWS + 1 }, (_, i) => `P${i % 9},M${i}`);
    expect(parseList(rows.join("\n"), ["P", "M"], "paste").error).toBe(
      "This list has more than 50,000 rows.",
    );
  });

  it("refuses more than 5,000 choices under one parent", () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `Bikes,M${i}`);
    expect(parseList(rows.join("\n"), ["P", "M"], "paste").error).toBe(
      "More than 5,000 choices under Bikes.",
    );
  });

  it("downloads as a CSV that a spreadsheet won't run", () => {
    const parsed = parseList(
      "Bikes, =HYPERLINK()\nBikes, Osprey",
      ["Product", "Model"],
      "paste",
    );
    const csv = listToCsv(["Product", "Model"], parsed.items);
    expect(csv.split("\r\n")[0]).toBe('"Product","Model"');
    expect(csv).toContain(`"Bikes","'=HYPERLINK()"`);
    expect(csvCell("+1")).toBe(`"'+1"`);
    expect(csvCell("@x")).toBe(`"'@x"`);
    expect(csvCell("-2")).toBe(`"'-2"`);
  });

  it("a sheet's rows merge repeats quietly", () => {
    const parsed = itemsFromTable(
      [
        { Product: "Bikes", Model: "Osprey", Code: "OS" },
        { Product: "Bikes", Model: "Osprey", Code: "OS" },
        { Product: "Scooters", Model: "Wren", Code: "" },
      ],
      { levels: [{ label: "Product" }, { label: "Model", value: "Code" }] },
      ["Product", "Model"],
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.items.filter((i) => i.level === 2).map((i) => i.value)).toEqual([
      "OS",
      "Wren",
    ]);
  });
});

describe("outputs", () => {
  it("reports show the 20 most picked, then Others and Not listed", () => {
    const values = [
      ...Array.from({ length: 25 }, (_, i) => ({ value: `c${i}`, label: `City ${i}` })),
      { value: "c0", label: "City 0" },
      { value: "Mine", label: "Mine", notListed: true },
    ];
    const bars = topPicks(values);
    expect(bars[0]).toEqual({ label: "City 0", count: 2 });
    expect(bars).toHaveLength(22);
    expect(bars.at(-2)).toEqual({ label: "Others", count: 5 });
    expect(bars.at(-1)).toEqual({ label: "Not listed", count: 1 });
  });

  it("webhooks get {value, label} and not_listed (acceptance 8)", () => {
    const payload = buildWebhookPayload({
      eventId: "e",
      formId: "f",
      responseId: "r",
      submittedAt: "2026-12-17T00:00:00Z",
      endingId: null,
      answers: {
        state: maharashtra,
        city: { value: "Lonavala", label: "Lonavala", notListed: true },
      },
    });
    expect(payload.answers.state).toEqual({ value: "IN.16", label: "Maharashtra" });
    expect(payload.answers.city).toEqual({
      value: "Lonavala",
      label: "Lonavala",
      not_listed: true,
    });
    expect(outgoingAnswer("plain")).toBe("plain");
  });

  it("integrations map State and City separately, as labels or values", () => {
    const schema = placesForm();
    const options = sourceOptions(schema).map((o) => o.value);
    expect(options).toEqual(
      expect.arrayContaining(["answer:state", "answer:state.value", "answer:city.value"]),
    );
    const ctx = {
      id: "r",
      completedAt: "2026-12-17T00:00:00Z",
      form: { title: "x" },
      schema,
      answers: { country: india, state: maharashtra, city: pune },
      hidden: {},
      variables: {},
    } as unknown as Parameters<typeof resolveSource>[0];
    expect(resolveSource(ctx, "answer:state")).toBe("Maharashtra");
    expect(resolveSource(ctx, "answer:state.value")).toBe("IN.16");
    expect(resolveSource(ctx, "answer:city.label")).toBe("Pune");
  });

  it("cross-tabs count levels by label", () => {
    const schema = placesForm();
    const [country, state] = schema.questions;
    const table = buildCrossTab(country, state, [
      new Map<string, unknown>([
        ["country", india],
        ["state", maharashtra],
      ]),
      new Map<string, unknown>([
        ["country", india],
        ["state", maharashtra],
      ]),
      new Map<string, unknown>([["country", india]]),
    ]);
    expect(table.rows.map((r) => r.label)).toEqual(["India", "No answer"]);
    expect(table.columns.map((c) => c.label)).toEqual(["Maharashtra", "No answer"]);
    expect(table.cells[0]).toEqual([2, 1]);
  });
});

describe("GeoNames files", () => {
  const countries = [
    "#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal\tPostalRegex\tLanguages\tgeonameid",
    "IN\tIND\t356\tIN\tIndia\tNew Delhi\t3287590\t1352617328\tAS\t.in\tINR\tRupee\t91\t\t\ten-IN\t1269750",
    "SG\tSGP\t702\tSN\tSingapore\tSingapore\t692.7\t5638676\tAS\t.sg\tSGD\tDollar\t65\t\t\ten-SG\t1880251",
  ].join("\n");
  const admin1 = "IN.16\tMaharashtra\tMaharashtra\t1264418\n";
  const city = (
    id: number,
    name: string,
    cc: string,
    a1: string,
    pop: number,
    code = "PPL",
  ) =>
    [
      id,
      name,
      name,
      "",
      "0",
      "0",
      "P",
      code,
      cc,
      "",
      a1,
      "",
      "",
      "",
      pop,
      "",
      "",
      "",
      "",
    ].join("\t");
  const cities = [
    city(1259229, "Pune", "IN", "16", 3124458, "PPLA2"),
    city(1880252, "Singapore", "SG", "", 3547809, "PPLC"),
    city(9999999, "Nowhere", "IN", "99", 20000),
  ].join("\n");

  it("parses countries, regions and places, and tidies the orphans", () => {
    const parsed = tidyPlaces(
      parseCountries(countries),
      parseAdmin1(admin1),
      parseCities(cities),
    );
    expect(parsed.countries.map((c) => c.iso2)).toEqual(["IN", "SG"]);
    expect(parsed.cities.find((c) => c.name === "Pune")?.admin1_code).toBe("IN.16");
    // A country with no regions gets one named after it; elsewhere
    // "Other areas".
    expect(parsed.admin1.find((a) => a.code === "SG.00")?.name).toBe("Singapore");
    expect(parsed.admin1.find((a) => a.code === "IN.00")?.name).toBe("Other areas");
    expect(parsed.cities.find((c) => c.name === "Nowhere")?.admin1_code).toBe("IN.00");
  });

  it("unzips a single-file archive", () => {
    const text = "1259229\tPune\n";
    const data = deflateRawSync(Buffer.from(text));
    const name = Buffer.from("cities.txt");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(text.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(text.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(0, 42);
    const centralStart = local.length + name.length + data.length;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length + name.length, 12);
    end.writeUInt32LE(centralStart, 16);
    const zip = Buffer.concat([local, name, data, central, name, end]);
    expect(unzipSingle(new Uint8Array(zip))).toBe(text);
  });
});
