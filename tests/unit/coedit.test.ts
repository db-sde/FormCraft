import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  applyCommands,
  commandTargets,
  diffCommands,
  rebase,
  selectionTarget,
  withoutTargets,
} from "@/domains/coedit/commands";
import {
  compareWithDraft,
  diffCounts,
  editorLimit,
  faceStack,
  fullMessage,
  initialsOf,
  keptDaysText,
  mentionEmailDue,
  mentionQuery,
  mentionsIn,
  commentPieces,
  peopleFrom,
  seatFree,
  snapshotLabel,
  targetLabel,
} from "@/domains/coedit/rules";

vi.mock("server-only", () => ({}));

const question = (id: string, order: number, label: string) => ({
  id,
  type: "short_text",
  order,
  label,
  required: false,
  settings: {},
});

const base: FormSchemaV1 = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Admissions enquiry 2027" },
  theme: {},
  logic: [],
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    question("name", 0, "Your name"),
    question("course", 1, "Course"),
    question("phone", 2, "Phone"),
    question("branch", 3, "Which branch suits you?"),
  ],
});

function edit(schema: FormSchemaV1, id: string, label: string): FormSchemaV1 {
  return {
    ...schema,
    questions: schema.questions.map((q) => (q.id === id ? { ...q, label } : q)),
  };
}

function move(schema: FormSchemaV1, id: string, to: number): FormSchemaV1 {
  const item = schema.questions.find((q) => q.id === id)!;
  const rest = schema.questions.filter((q) => q.id !== id);
  rest.splice(to, 0, item);
  return { ...schema, questions: rest.map((q, i) => ({ ...q, order: i })) };
}

const ids = (s: FormSchemaV1) => s.questions.map((q) => q.id);

describe("co-editing commands (P3 spec 50)", () => {
  it("diffs nothing for the same draft", () => {
    expect(diffCommands(base, base)).toEqual([]);
  });

  it("a text edit is one set on its question", () => {
    const commands = diffCommands(base, edit(base, "course", "Programme"));
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ target: "q:course", op: "set" });
    expect(commandTargets(commands)).toEqual({ targets: ["q:course"], deleted: [] });
  });

  it("a move is structure only (no lock), and order isn't a change", () => {
    const commands = diffCommands(base, move(base, "phone", 0));
    expect(commands).toEqual([
      { target: "structure", op: "move", kind: "q", id: "phone", after: null },
    ]);
    expect(commandTargets(commands).targets).toEqual([]);
  });

  it("Ana's move and Ravi's edit both land (the spec's example)", () => {
    const ana = diffCommands(base, move(base, "phone", 0));
    const ravi = diffCommands(base, edit(base, "course", "Programme"));
    const server = applyCommands(applyCommands(base, ana), ravi);
    expect(ids(server)).toEqual(["phone", "name", "course", "branch"]);
    expect(server.questions.find((q) => q.id === "course")?.label).toBe("Programme");
    expect(server.questions.map((q) => q.order)).toEqual([0, 1, 2, 3]);
  });

  it("adds after the right question, and at the end if that one is gone", () => {
    const added = {
      ...base,
      questions: [
        ...base.questions.slice(0, 2),
        question("email", 2, "Email"),
        ...base.questions.slice(2),
      ].map((q, i) => ({ ...q, order: i })),
    } as FormSchemaV1;
    const commands = diffCommands(base, added);
    expect(commands[0]).toMatchObject({ op: "add", id: "email", after: "course" });
    expect(commandTargets(commands).targets).toContain("q:email");
    const withoutCourse = {
      ...base,
      questions: base.questions.filter((q) => q.id !== "course"),
    };
    expect(ids(applyCommands(withoutCourse, commands)).at(-1)).toBe("email");
  });

  it("a delete is listed as deleted (refused while someone holds it)", () => {
    const deleted = {
      ...base,
      questions: base.questions.filter((q) => q.id !== "phone"),
    };
    const commands = diffCommands(base, deleted as FormSchemaV1);
    expect(commandTargets(commands)).toEqual({ targets: [], deleted: ["q:phone"] });
  });

  it("is lenient: setting a deleted question does nothing", () => {
    const deleted = {
      ...base,
      questions: base.questions.filter((q) => q.id !== "course"),
    } as FormSchemaV1;
    const after = applyCommands(deleted, diffCommands(base, edit(base, "course", "X")));
    expect(ids(after)).toEqual(["name", "phone", "branch"]);
  });

  it("rebases this tab's unsaved edits onto a newer server draft", () => {
    const server = edit(base, "name", "Full name");
    const local = edit(base, "branch", "Nearest branch");
    const merged = rebase(server, base, local);
    expect(merged.questions.find((q) => q.id === "name")?.label).toBe("Full name");
    expect(merged.questions.find((q) => q.id === "branch")?.label).toBe("Nearest branch");
    expect(rebase(server, base, base)).toBe(server);
  });

  it("theme and settings are parts of their own", () => {
    const next = {
      ...base,
      theme: { ...base.theme, accent: "#123456" },
      meta: { ...base.meta, title: "New title" },
    } as FormSchemaV1;
    const targets = diffCommands(base, next).map((c) => c.target);
    expect(targets).toEqual(["design", "settings:meta"]);
  });

  it("drops commands on a part someone else holds; moves still go", () => {
    const next = move(edit(edit(base, "course", "A"), "name", "B"), "phone", 0);
    const kept = withoutTargets(diffCommands(base, next), new Set(["q:course"]));
    expect(kept.map((c) => c.target)).not.toContain("q:course");
    expect(kept.some((c) => c.op === "move")).toBe(true);
    expect(kept.map((c) => c.target)).toContain("q:name");
  });

  it("sends logic rules one at a time, each locking its own question", () => {
    const rule = (id: string, questionId: string, to = "end") => ({
      id,
      on: { event: "question_answered", questionId },
      then: [{ type: "jump", to }],
    });
    const withRules = (rules: unknown[]) =>
      ({ ...base, rules }) as unknown as FormSchemaV1;
    const before = withRules([rule("r3", "course"), rule("r9", "branch")]);
    // Ana edits the rule on Course; Ravi, meanwhile, the one on Branch.
    const anas = withRules([rule("r3", "course", "x"), rule("r9", "branch")]);
    const ravis = withRules([rule("r3", "course"), rule("r9", "branch", "y")]);
    const anaCommands = diffCommands(before, anas);
    expect(anaCommands).toEqual([
      { target: "rule:r3", op: "set", value: rule("r3", "course", "x") },
    ]);
    expect(commandTargets(anaCommands, before).targets).toEqual(["q:course"]);
    const ravisCommands = diffCommands(before, ravis);
    expect(commandTargets(ravisCommands, before).targets).toEqual(["q:branch"]);
    // Both land, merged by rule id.
    const merged = applyCommands(applyCommands(before, anaCommands), ravisCommands) as {
      rules?: unknown[];
    };
    expect(merged.rules).toEqual([rule("r3", "course", "x"), rule("r9", "branch", "y")]);
    // Someone holding Course keeps only Ana's rule back.
    expect(withoutTargets(anaCommands, new Set(["q:course"]), before)).toEqual([]);
    expect(withoutTargets(ravisCommands, new Set(["q:course"]), before)).toHaveLength(1);
    // A new rule goes where it was put; a deleted one is unset; a rule
    // moved to another question needs both questions.
    const added = withRules([
      rule("r3", "course"),
      rule("r5", "phone"),
      rule("r9", "branch"),
    ]);
    expect(diffCommands(before, added)).toEqual([
      { target: "rule:r5", op: "set", value: rule("r5", "phone"), after: "r3" },
    ]);
    expect(
      (
        applyCommands(before, diffCommands(before, added)) as { rules?: { id: string }[] }
      ).rules?.map((r) => r.id),
    ).toEqual(["r3", "r5", "r9"]);
    const removed = withRules([rule("r9", "branch")]);
    expect(diffCommands(before, removed)).toEqual([{ target: "rule:r3", op: "unset" }]);
    expect(commandTargets(diffCommands(before, removed), before).targets).toEqual([
      "q:course",
    ]);
    const moved = withRules([rule("r3", "phone"), rule("r9", "branch")]);
    expect(commandTargets(diffCommands(before, moved), before).targets.sort()).toEqual([
      "q:course",
      "q:phone",
    ]);
    // A rule someone else deleted isn't brought back by an edit.
    expect(
      (applyCommands(removed, anaCommands) as { rules?: { id: string }[] }).rules?.map(
        (r) => r.id,
      ),
    ).toEqual(["r9"]);
  });

  it("a restore ('*') drops every pending change", () => {
    const next = edit(base, "course", "A");
    expect(withoutTargets(diffCommands(base, next), new Set(["*"]))).toEqual([]);
  });

  it("maps builder selections to parts", () => {
    expect(selectionTarget({ kind: "question", id: "x" })).toBe("q:x");
    expect(selectionTarget({ kind: "ending", id: "end" })).toBe("ending:end");
    expect(selectionTarget({ kind: "theme" })).toBe("design");
    expect(selectionTarget({ kind: "logic" })).toBe("settings:rules");
    expect(selectionTarget({ kind: "question", id: undefined })).toBeNull();
  });
});

describe("co-editing rules (P3 spec 50)", () => {
  it("ten editors on co-editing plans, one otherwise", () => {
    expect(editorLimit(true)).toBe(10);
    expect(editorLimit(false)).toBe(1);
    expect(fullMessage(10)).toBe(
      "10 people are editing this form. You can view it and comment.",
    );
    // Comments are Pro and up, so the one-editor message doesn't offer them.
    expect(fullMessage(1)).not.toContain("comment");
  });

  it("one face per person, colours by join order", () => {
    const people = peopleFrom([
      {
        userId: "u2",
        name: "Ravi Kumar",
        sessionId: "b",
        joinedAt: 2,
        selected: null,
        mode: "edit",
      },
      {
        userId: "u1",
        name: "Ana Fernandes",
        sessionId: "a",
        joinedAt: 1,
        selected: "q:x",
        mode: "edit",
      },
      {
        userId: "u1",
        name: "Ana Fernandes",
        sessionId: "c",
        joinedAt: 3,
        selected: "q:y",
        mode: "view",
      },
    ]);
    expect(people.map((p) => p.initials)).toEqual(["AF", "RK"]);
    expect(people[0].sessions).toEqual(["a", "c"]);
    expect(people[0].selected).toEqual(["q:x", "q:y"]);
    expect(people[0].colour).not.toBe(people[1].colour);
    expect(initialsOf("Priya")).toBe("PR");
  });

  it("shows four faces and +n", () => {
    expect(faceStack([1, 2, 3, 4, 5, 6])).toEqual({ shown: [1, 2, 3, 4], more: 2 });
  });

  it("an eleventh person views; a second tab of an editor doesn't count", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      userId: `u${i}`,
      mode: "edit" as const,
    }));
    expect(seatFree(ten, "new", 10)).toBe(false);
    expect(seatFree(ten, "u3", 10)).toBe(true);
    expect(seatFree(ten.slice(0, 9), "new", 10)).toBe(true);
  });

  it("finds mentions by full name, longest first", () => {
    const members = [
      { userId: "ana", name: "Ana" },
      { userId: "anaf", name: "Ana Fernandes" },
      { userId: "priya", name: "Priya Nair" },
    ];
    expect(mentionsIn("@Priya Nair can we add Hinjewadi?", members)).toEqual(["priya"]);
    expect(mentionsIn("cc @Ana Fernandes, @ana", members).sort()).toEqual([
      "ana",
      "anaf",
    ]);
    expect(mentionsIn("email me at a@b.com", members)).toEqual([]);
    expect(commentPieces("hi @Priya Nair!", ["Priya Nair"])).toEqual([
      { text: "hi ", mention: false },
      { text: "@Priya Nair", mention: true },
      { text: "!", mention: false },
    ]);
    expect(mentionQuery("thanks @Pri")).toBe("Pri");
    expect(mentionQuery("no mention")).toBeNull();
  });

  it("one mention email per person per form per 10 minutes", () => {
    expect(mentionEmailDue(null, 0)).toBe(true);
    expect(mentionEmailDue(0, 9 * 60_000)).toBe(false);
    expect(mentionEmailDue(0, 10 * 60_000)).toBe(true);
  });

  it("labels parts and versions", () => {
    expect(targetLabel("q:branch", base)).toContain("4");
    expect(targetLabel("design", base)).toBe("Design");
    expect(snapshotLabel({ kind: "publish", publishedVersion: 14, name: null })).toBe(
      "Published · v14",
    );
    expect(
      snapshotLabel({ kind: "auto", publishedVersion: null, name: "Before fees" }),
    ).toBe("Named: Before fees");
    expect(keptDaysText(90, "Pro")).toContain("90 days");
    expect(keptDaysText(365, "Business")).toContain("1 year");
  });

  it("compares a version with the draft by question id", () => {
    const draft = {
      ...edit(base, "course", "Programme"),
      questions: [
        ...edit(base, "course", "Programme").questions.filter((q) => q.id !== "phone"),
        question("email", 3, "Email"),
      ],
    } as FormSchemaV1;
    const rows = compareWithDraft(base, draft);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get("course")?.status).toBe("changed");
    expect(byId.get("course")?.note).toBe("title was “Course”");
    expect(byId.get("phone")?.status).toBe("removed");
    expect(byId.get("email")?.status).toBe("added");
    expect(diffCounts(rows)).toMatchObject({ added: 1, changed: 1, removed: 1 });
  });
});

describe("channel tokens (P3 spec 50)", () => {
  it("are short-lived anon tokens naming the form and person", async () => {
    const { mintChannelToken } = await import("@/domains/coedit/token");
    const secret = "x".repeat(40);
    const minted = mintChannelToken("form-1", "user-1", 1_000_000, secret)!;
    const [h, p, s] = minted.token.split(".");
    expect(createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url")).toBe(s);
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(payload).toMatchObject({
      role: "anon",
      coedit_form: "form-1",
      coedit_user: "user-1",
    });
    expect(payload.sub).toBeUndefined();
    expect(payload.exp - payload.iat).toBe(30);
    expect(mintChannelToken("f", "u", 0, undefined)).toBeNull();
    expect(mintChannelToken("f", "u", 0, "short")).toBeNull();
  });
});
