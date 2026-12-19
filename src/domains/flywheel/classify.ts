/**
 * A form started blank gets its kind on publish (growth flywheel v1,
 * part 2), so its "Make one like this" card can open a template of the
 * same kind. A keyword match on the title and question text, not an AI
 * call: it runs on every first publish of a Free form, costs the creator
 * no AI credits and sends their questions nowhere (DECISIONS.md,
 * 2026-12-14). Null when nothing matches: the card then uses general
 * wording.
 */

const KEYWORDS: readonly [category: string, words: RegExp][] = [
  [
    "events",
    /\b(event|race|fun run|marathon|5k|10k|tickets?|rsvp|attend(ing|ance)?|registration|register|sign[- ]?up|workshop|conference|webinar|meetup)\b/,
  ],
  ["trivia-quizzes", /\b(quiz|trivia|score|correct answer|test your knowledge)\b/],
  [
    "personality-quizzes",
    /\b(personality|which .* are you|what .* are you|find your|recommend(ation)?)\b/,
  ],
  ["polls-voting", /\b(poll|vote|voting|ballot|elect(ion)?)\b/],
  [
    "hr-recruiting",
    /\b(job|applicant|cv|résumé|resume|hiring|recruit(ing|ment)?|position|candidate|interview)\b/,
  ],
  [
    "employee-engagement",
    /\b(employee|staff|team survey|engagement|pulse|morale|workplace)\b/,
  ],
  [
    "customer-feedback",
    /\b(feedback|review|rate (us|your)|satisfaction|nps|how did we do|experience with)\b/,
  ],
  [
    "customer-support",
    /\b(support|help ?desk|ticket|bug report|issue|complaint|problem)\b/,
  ],
  ["orders-payments", /\b(order|buy|purchase|checkout|payment|pay|price|product|shop)\b/],
  ["bookings", /\b(book(ing)?|appointment|reservation|reserve|schedule a|slot)\b/],
  ["sales-quotes", /\b(quote|estimate|pricing request|proposal)\b/],
  [
    "lead-generation",
    /\b(lead|demo|get in touch|enquiry|inquiry|newsletter|subscribe|waitlist|wait list)\b/,
  ],
  ["market-research", /\b(survey|research|questionnaire|market|study)\b/],
  [
    "education",
    /\b(student|school|class|course|teacher|lesson|enrol(l)?(ment)?|admission|parent)\b/,
  ],
  [
    "health-wellness",
    /\b(health|patient|intake|medical|clinic|therapy|wellness|fitness|symptom)\b/,
  ],
  [
    "real-estate",
    /\b(property|tenant|rent(al)?|landlord|real estate|viewing|apartment|house)\b/,
  ],
  [
    "nonprofit",
    /\b(volunteer|donat(e|ion)|charity|nonprofit|non-profit|community|member(ship)?)\b/,
  ],
  ["applications", /\b(application|apply|grant|scholarship|submission|nominat(e|ion))\b/],
  [
    "product-saas",
    /\b(onboarding|beta|feature request|product|app|software|churn|cancel(lation)?)\b/,
  ],
  ["agencies-freelancers", /\b(client|brief|project|agency|freelanc(e|er)|creative)\b/],
  ["hospitality-retail", /\b(restaurant|hotel|guest|menu|table|venue|store|cafe|café)\b/],
  ["contact-website", /\b(contact|message us|reach (out|us)|get in touch|website)\b/],
];

type ClassifiedSchema = {
  meta: { title: string; description?: string };
  questions: readonly { label?: string; type: string; settings?: unknown }[];
  variables?: readonly unknown[];
  outcomes?: { on?: boolean } | null;
};

/** Quiz kinds, given only to forms that are quizzes (bug list HF-81: a
 * form asking "Which plan are you on?" got a personality quiz card). */
const QUIZ_KINDS = new Set(["trivia-quizzes", "personality-quizzes"]);

function quizKinds(schema: ClassifiedSchema): Set<string> {
  const kinds = new Set<string>();
  if (schema.outcomes?.on) kinds.add("personality-quizzes");
  const marked = schema.questions.some((q) => {
    const options = (q.settings as { options?: unknown } | undefined)?.options;
    return (
      Array.isArray(options) &&
      options.some((o) => (o as { correct?: unknown } | null)?.correct === true)
    );
  });
  if (marked) kinds.add("trivia-quizzes");
  // A score could be either kind.
  if ((schema.variables?.length ?? 0) > 0) {
    kinds.add("trivia-quizzes");
    kinds.add("personality-quizzes");
  }
  return kinds;
}

/** Whether a kind suits the form: a quiz kind only for a quiz. Used by
 * the badge link, the end card and the closed page alike. */
export function categoryFits(category: string | null, schema: ClassifiedSchema): boolean {
  if (!category) return false;
  return !QUIZ_KINDS.has(category) || quizKinds(schema).has(category);
}

export function classifyForm(schema: ClassifiedSchema): string | null {
  const title = schema.meta.title.toLowerCase();
  const rest = [
    schema.meta.description ?? "",
    ...schema.questions.map((q) => q.label ?? ""),
  ]
    .join(" \n ")
    .toLowerCase();
  let best: { category: string; score: number } | null = null;
  const quiz = quizKinds(schema);
  for (const [category, words] of KEYWORDS) {
    if (QUIZ_KINDS.has(category) && !quiz.has(category)) continue;
    // The title says the most about what a form is for.
    const score =
      (words.test(title) ? 3 : 0) +
      (rest.match(new RegExp(words.source, "g"))?.length ?? 0);
    if (score > 0 && (!best || score > best.score)) best = { category, score };
  }
  return best?.category ?? null;
}
