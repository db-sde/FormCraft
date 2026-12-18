import { parseFormSchema, type FormSchemaV1 } from "@/domains/forms/schema";

/** A 10-question admissions form for the chat-agent tests (P3 spec 51). */
export const chatFormRaw = {
  schemaVersion: 1,
  meta: { title: "Admissions enquiry" },
  theme: {
    primaryColor: "#1F8A70",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks, we'll call you soon", isDefault: true }],
  logic: [],
  hiddenFields: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Your full name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 1,
      label: "Your email",
      required: true,
      settings: {},
    },
    {
      id: "q_exam",
      type: "single_select",
      order: 2,
      label: "Which exam are you preparing for?",
      required: true,
      settings: {
        options: [
          { id: "o_jee", label: "JEE Main" },
          { id: "o_neet", label: "NEET" },
          { id: "o_cet", label: "MHT-CET" },
        ],
      },
    },
    {
      id: "q_batch",
      type: "single_select",
      order: 3,
      label: "Which batch suits you?",
      required: true,
      settings: {
        options: [
          { id: "o_weekday", label: "Weekday" },
          { id: "o_weekend", label: "Weekend" },
        ],
      },
    },
    {
      id: "q_city",
      type: "short_text",
      order: 4,
      label: "Which city are you joining from?",
      required: true,
      settings: {},
    },
    {
      id: "q_class",
      type: "short_text",
      order: 5,
      label: "Which class are you in?",
      required: true,
      settings: {},
    },
    {
      id: "q_school",
      type: "short_text",
      order: 6,
      label: "Your school or college",
      required: true,
      settings: {},
    },
    {
      id: "q_phone",
      type: "phone",
      order: 7,
      label: "Your phone number",
      required: true,
      settings: {},
    },
    {
      id: "q_marks",
      type: "number",
      order: 8,
      label: "Marks in your last exam (%)",
      required: true,
      settings: { min: 0, max: 100 },
    },
    {
      id: "q_ok",
      type: "yes_no",
      order: 9,
      label: "Can we message you on WhatsApp?",
      required: true,
      settings: {},
    },
  ],
};

export const chatForm: FormSchemaV1 = parseFormSchema(chatFormRaw);

/** Priya's answers, as a classic response would store them. */
export const priyaAnswers = {
  q_name: "Priya Shah",
  q_email: "priya@mail.com",
  q_exam: "o_neet",
  q_batch: "o_weekend",
  q_city: "Pune",
  q_class: "Class 12",
  q_school: "Fergusson College",
  q_phone: "+919876543210",
  q_marks: 88,
  q_ok: true,
};
