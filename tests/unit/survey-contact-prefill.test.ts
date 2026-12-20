import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { inviteFill } from "@/domains/surveys/invite";
import { defaultEmail } from "@/domains/surveys/model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** Bug list HF-109: "Fill in what you know" fills a contact question's parts. */
describe("prefilling a contact question from a contact list", () => {
  const schema = {
    schemaVersion: 1,
    meta: { title: "Feedback" },
    theme: {},
    endings: [],
    logic: [],
    questions: [
      {
        id: "q_contact",
        type: "contact_info",
        label: "Your details",
        required: false,
        order: 0,
        settings: { fields: ["name", "email", "phone"], requiredFields: [] },
      },
    ],
  } as unknown as FormSchemaV1;

  it("fills the name and email parts, first and last names together", () => {
    const email = {
      ...defaultEmail("Kiran Realty", "owner@example.com"),
      prefill: [
        {
          field: "first_name",
          target: { kind: "question", id: "q_contact", locked: false, part: "name" },
        },
        {
          field: "last_name",
          target: { kind: "question", id: "q_contact", locked: false, part: "name" },
        },
        {
          field: "email",
          target: { kind: "question", id: "q_contact", locked: true, part: "email" },
        },
      ],
    };
    const fill = inviteFill(
      {
        contact_email: "asha@example.com",
        email,
        fields: {},
        first_name: "Asha",
        last_name: "Menon",
        form_id: "00000000-0000-0000-0000-000000000001",
        links_close_at: "",
        recipient_id: "r",
        response_id: "",
        send_id: "s",
        send_status: "sent",
        sent_at: new Date().toISOString(),
        status: "sent",
        workspace_id: "w",
      } as unknown as Parameters<typeof inviteFill>[0],
      schema,
    );
    expect(fill.answers.q_contact).toEqual({
      name: "Asha Menon",
      email: "asha@example.com",
    });
    // A part is never locked: the person fills in the rest.
    expect(fill.locked).toEqual([]);
  });
});
