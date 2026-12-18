import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import { respondentSchema } from "@/domains/forms/respondent-schema";
import {
  answerChoices,
  answerReview,
  buildPollResults,
  pollQuestions,
} from "@/domains/responses/after-submit";
import { convertLibraryTemplate } from "@/domains/templates/library";
import { localEndingExtras } from "@/components/runtime/form-runtime";

const library = (category: string, slug: string) =>
  convertLibraryTemplate(
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          "..",
          "..",
          "website",
          "src",
          "data",
          "templates-v2",
          "templates",
          category,
          `${slug}.json`,
        ),
        "utf8",
      ),
    ),
  ).schema;

const quiz = parseFormSchema(library("trivia-quizzes", "world-capitals-quiz"));
const poll = parseFormSchema(library("polls-voting", "product-name-vote-poll"));

describe("template settings for polls and quizzes", () => {
  it("a poll shows results after voting, one vote per person", () => {
    expect(poll.meta).toMatchObject({
      liveResults: "after_submit",
      oneResponsePerPerson: true,
    });
    expect(poll.meta.answerReview).toBeUndefined();
    // The short-text idea box isn't totalled, only the choice.
    expect(pollQuestions(poll).map((q) => q.id)).toEqual(["q1"]);
  });

  it("a graded quiz reviews answers, with explanations kept off the page", () => {
    expect(quiz.meta.answerReview).toBe(true);
    const q1 = quiz.questions.find((q) => q.id === "q1")!;
    expect(q1.explanation).toMatch(/Canberra/);
    const sent = respondentSchema(quiz);
    expect(JSON.stringify(sent)).not.toContain("purpose-built");
    expect(JSON.stringify(sent)).not.toContain('"correct"');
  });
});

describe("poll results", () => {
  it("totals every option in form order, other answers together", () => {
    const results = buildPollResults(poll, [
      { question_id: "q1", choice: null, votes: 4 },
      { question_id: "q1", choice: "b", votes: 3 },
      { question_id: "q1", choice: "__other", votes: 1 },
      { question_id: "q2", choice: "ignored", votes: 9 },
    ]);
    expect(results.questions).toHaveLength(1);
    const q1 = results.questions[0]!;
    expect(q1.answered).toBe(4);
    expect(q1.choices.map((c) => [c.id, c.count, c.percent])).toEqual([
      ["a", 0, 0],
      ["b", 3, 75],
      ["c", 0, 0],
      ["d", 0, 0],
      ["__other", 1, 25],
    ]);
  });

  it("no votes yet: every option at 0%", () => {
    const q1 = buildPollResults(poll, []).questions[0]!;
    expect(q1.answered).toBe(0);
    expect(q1.choices.every((c) => c.percent === 0)).toBe(true);
  });

  it("reads stored answers as the database counts them", () => {
    expect(answerChoices("b")).toEqual(["b"]);
    expect(answerChoices(["a", "other:Purple"])).toEqual(["a", "__other"]);
    expect(answerChoices(true)).toEqual(["true"]);
    expect(answerChoices(undefined)).toEqual([]);
  });
});

describe("answer review", () => {
  it("marks each answered question right or not, with the right answer", () => {
    const review = answerReview(quiz, { q1: "b", q2: "a" });
    expect(review).toHaveLength(2);
    expect(review[0]).toMatchObject({ questionId: "q1", correct: ["b"], right: true });
    expect(review[0]!.explanation).toMatch(/Canberra/);
    expect(review[1]).toMatchObject({ questionId: "q2", right: false });
  });

  it("a checkbox question is right only with exactly the right ones", () => {
    const schema = parseFormSchema({
      ...quiz,
      questions: [
        ...quiz.questions,
        {
          id: "qm",
          order: 99,
          type: "multi_select",
          label: "Which are planets?",
          required: false,
          settings: {
            options: [
              { id: "x", label: "Mars", correct: true },
              { id: "y", label: "Venus", correct: true },
              { id: "z", label: "Moon" },
            ],
          },
        },
      ],
    });
    const right = (value: unknown) =>
      answerReview(schema, { qm: value }).find((r) => r.questionId === "qm")!.right;
    expect(right(["x", "y"])).toBe(true);
    expect(right(["x"])).toBe(false);
    expect(right(["x", "y", "z"])).toBe(false);
  });

  it("the builder's preview works it out itself; the live form gets it from the server", () => {
    expect(localEndingExtras(quiz, { q1: "b" }).review).toHaveLength(1);
    expect(localEndingExtras(respondentSchema(quiz), { q1: "b" }).review).toEqual([]);
    expect(localEndingExtras(poll, { q1: "a" })).toEqual({});
  });
});
