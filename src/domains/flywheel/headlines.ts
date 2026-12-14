/**
 * The words on the "Make one like this" card, by the form's category
 * (growth flywheel v1, part 2). One table, so the wording can change in
 * one place. Keys are the template library's category ids
 * (content/template-library/categories.json); a form with no category
 * gets the general wording.
 *
 * - endcard: the thank-you card's question ("Need a ... form?").
 * - closedTitle / closedBody: the closed and full pages (screen 05).
 */
export type CardWords = {
  endcard: string;
  closedTitle: string;
  closedBody: string;
};

export const GENERAL_WORDS: CardWords = {
  endcard: "Need a form like this?",
  closedTitle: "Need a form of your own?",
  closedBody: "Make a form people enjoy filling in, free.",
};

export const CARD_WORDS: Readonly<Record<string, CardWords>> = {
  "lead-generation": {
    endcard: "Need a form that brings in leads?",
    closedTitle: "Looking for more leads?",
    closedBody: "Make a lead form that people finish, free.",
  },
  "sales-quotes": {
    endcard: "Need a quote request form?",
    closedTitle: "Sending quotes to customers?",
    closedBody: "Make a quote request form with prices worked out for you, free.",
  },
  "orders-payments": {
    endcard: "Need an order form?",
    closedTitle: "Taking orders of your own?",
    closedBody: "Make an order form with products and payments, free.",
  },
  bookings: {
    endcard: "Need a booking form?",
    closedTitle: "Taking bookings of your own?",
    closedBody: "Make a booking form with times people can pick, free.",
  },
  "customer-feedback": {
    endcard: "Need a feedback form?",
    closedTitle: "Want to hear from your customers?",
    closedBody: "Make a feedback form people actually finish, free.",
  },
  "customer-support": {
    endcard: "Need a support request form?",
    closedTitle: "Handling support requests?",
    closedBody: "Make a support form that sends each request to the right place, free.",
  },
  "market-research": {
    endcard: "Need a survey?",
    closedTitle: "Running your own survey?",
    closedBody: "Make a survey with charts of the answers, free.",
  },
  "hr-recruiting": {
    endcard: "Need a job application form?",
    closedTitle: "Hiring for your own team?",
    closedBody: "Make a job application form with CV uploads, free.",
  },
  "employee-engagement": {
    endcard: "Need a team survey?",
    closedTitle: "Checking in with your own team?",
    closedBody: "Make an anonymous team survey, free.",
  },
  events: {
    endcard: "Need a race or event sign-up form?",
    closedTitle: "Running your own event?",
    closedBody: "Make a sign-up form with places, payments and a waiting list, free.",
  },
  education: {
    endcard: "Need a form for your school or class?",
    closedTitle: "Running a class or school?",
    closedBody: "Make an enrolment or feedback form for it, free.",
  },
  "trivia-quizzes": {
    endcard: "Need a quiz like this?",
    closedTitle: "Want to run your own quiz?",
    closedBody: "Make a quiz with scores and right answers, free.",
  },
  "personality-quizzes": {
    endcard: "Need a quiz like this?",
    closedTitle: "Want a quiz of your own?",
    closedBody: "Make a personality or product quiz with its own results, free.",
  },
  "polls-voting": {
    endcard: "Need a poll like this?",
    closedTitle: "Want to run your own poll?",
    closedBody: "Make a poll with live results, free.",
  },
  "health-wellness": {
    endcard: "Need an intake form for your clients?",
    closedTitle: "Seeing clients of your own?",
    closedBody: "Make an intake or booking form for them, free.",
  },
  "real-estate": {
    endcard: "Need a property enquiry form?",
    closedTitle: "Letting or selling property?",
    closedBody: "Make an enquiry or viewing form, free.",
  },
  nonprofit: {
    endcard: "Need a form for your group or charity?",
    closedTitle: "Running a group or charity?",
    closedBody: "Make a volunteer or membership form, free.",
  },
  applications: {
    endcard: "Need an application form?",
    closedTitle: "Taking applications of your own?",
    closedBody: "Make an application form with uploads and a review, free.",
  },
  "product-saas": {
    endcard: "Need a form for your product?",
    closedTitle: "Building a product?",
    closedBody: "Make a feedback, waitlist or onboarding form, free.",
  },
  "agencies-freelancers": {
    endcard: "Need a client intake form?",
    closedTitle: "Working with clients?",
    closedBody: "Make a client brief or intake form, free.",
  },
  "hospitality-retail": {
    endcard: "Need a form for your shop or venue?",
    closedTitle: "Running a shop or venue?",
    closedBody: "Make a reservation, order or feedback form, free.",
  },
  "contact-website": {
    endcard: "Need a contact form for your website?",
    closedTitle: "Need a form for your website?",
    closedBody: "Make a contact form that fits your site, free.",
  },
};

export function cardWords(category: string | null | undefined): CardWords {
  return (category && CARD_WORDS[category]) || GENERAL_WORDS;
}
