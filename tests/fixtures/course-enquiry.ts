/**
 * The Formflow pack's "Course enquiry" example (flow map screens), plus
 * question 7, "Monthly budget?", reached only by the "More than 5"
 * rule after question 4. Used by the flow map's unit and e2e tests.
 *
 * Paths: 3 sends "Online MBA" to 4, "Certificate" to 6 and "Just
 * browsing" to "Thanks for visiting"; 4 sends "Less than 2" to "Not
 * eligible yet" and "More than 5" to 7; 5 always ends with "We'll call
 * you"; 6 always ends with "Course list sent" (the default).
 */
const choice = (
  id: string,
  order: number,
  label: string,
  options: [string, string][],
) => ({
  id,
  type: "single_select",
  order,
  label,
  required: true,
  settings: {
    allowOther: false,
    options: options.map(([oid, olabel]) => ({ id: oid, label: olabel })),
  },
});

const jump = (id: string, questionId: string, option: string, to: string) => ({
  id,
  on: { event: "question_answered", questionId },
  when: {
    type: "compare",
    left: { type: "answer", questionId },
    op: "eq",
    right: { type: "literal", value: option },
  },
  then: [{ type: "jump_to_question", questionId: to }],
});

const end = (
  id: string,
  questionId: string,
  option: string | null,
  endingId: string,
) => ({
  id,
  on: { event: "question_answered", questionId },
  ...(option
    ? {
        when: {
          type: "compare",
          left: { type: "answer", questionId },
          op: "eq",
          right: { type: "literal", value: option },
        },
      }
    : {}),
  then: [{ type: "jump_to_ending", endingId }],
});

export const COURSE_ENQUIRY = {
  schemaVersion: 1,
  meta: { title: "Course enquiry" },
  theme: {},
  endings: [
    { id: "e_call", title: "We'll call you", isDefault: false },
    { id: "e_not", title: "Not eligible yet", isDefault: false },
    { id: "e_list", title: "Course list sent", isDefault: true },
    { id: "e_thanks", title: "Thanks for visiting", isDefault: false },
  ],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Your name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 1,
      label: "Email",
      required: true,
      settings: {},
    },
    choice("q_goal", 2, "What are you looking for?", [
      ["mba", "Online MBA"],
      ["cert", "Certificate"],
      ["browse", "Just browsing"],
    ]),
    choice("q_exp", 3, "Years of work experience?", [
      ["lt2", "Less than 2"],
      ["mid", "2 to 5"],
      ["gt5", "More than 5"],
    ]),
    {
      id: "q_start",
      type: "date",
      order: 4,
      label: "Preferred start date",
      required: true,
      settings: {},
    },
    choice("q_topic", 5, "Which topic?", [
      ["data", "Data"],
      ["design", "Design"],
      ["marketing", "Marketing"],
    ]),
    {
      id: "q_budget",
      type: "number",
      order: 6,
      label: "Monthly budget?",
      required: true,
      settings: {},
    },
  ],
  rules: [
    jump("r_mba", "q_goal", "mba", "q_exp"),
    jump("r_cert", "q_goal", "cert", "q_topic"),
    end("r_browse", "q_goal", "browse", "e_thanks"),
    end("r_lt2", "q_exp", "lt2", "e_not"),
    jump("r_gt5", "q_exp", "gt5", "q_budget"),
    end("r_call", "q_start", null, "e_call"),
    end("r_list", "q_topic", null, "e_list"),
  ],
};
