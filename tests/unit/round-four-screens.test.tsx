// @vitest-environment jsdom
import { useEffect, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

/** Round-four list (27 Dec 2026): whole panels, with the server and the
 * PDF viewer stood in for. */

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/app/(form)/forms/[id]/(sections)/settings/actions", () => ({
  closeFormNowAction: vi.fn(),
  updateAvailabilityAction: vi.fn(),
  updateSlugAction: vi.fn(),
}));
const pdf = vi.hoisted(() => ({ pages: 1 }));
vi.mock("@/components/signatures/pdf-pages", () => ({
  PdfPages: ({ onLoad }: { onLoad?: (pages: number, response: Response) => void }) => {
    // Once, as the real one does for a document.
    const first = useRef(onLoad);
    useEffect(() => first.current?.(pdf.pages, new Response()), []);
    return null;
  },
}));

import { EditFormRuntime } from "@/app/e/[token]/edit-form-runtime";
import {
  OpenClosingEditor,
  type OpenClosingValues,
} from "@/components/forms/open-closing-editor";
import { SigningSetupEditor } from "@/components/signatures/signing-setup";
import { createQuestion } from "@/domains/forms/builder";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { DEFAULT_SETUP, type FieldInput } from "@/domains/signatures/setup";

afterEach(cleanup);

describe("Open & closing's summary (R4-1)", () => {
  const values: OpenClosingValues = {
    formTitle: "Test",
    opensAt: null,
    scheduleTz: "America/New_York",
    notOpen: { title: null, message: null, button: null, showCountdown: false },
    closesAt: null,
    closedNow: false,
    closedTitle: null,
    closedMessage: null,
    closedButton: null,
    responseCap: null,
    fullMessage: null,
    accepted: 0,
    passwordProtected: false,
    archived: false,
    slug: "test",
  };
  const show = (initial: Partial<OpenClosingValues>) =>
    render(
      <OpenClosingEditor
        formId="f"
        appUrl="https://example.com"
        initial={{ ...values, ...initial }}
        part="open"
        canManage
      />,
    ).container.querySelector("dl time");

  // 6 January in UTC and in India, still the 5th in New York.
  const at = "2099-01-06T02:30:00Z";

  it.each(["closesAt", "opensAt"])("names %s in the form's own zone", (field) => {
    const time = show({ [field]: at });
    expect(time).toHaveTextContent(/^5 Jan 2099, (9:30 PM|21:30)$/);
    expect(time).toHaveAttribute("dateTime", at);
  });
});

describe("the signing setup's count (R4-8)", () => {
  const field = (id: string): FieldInput => ({
    id,
    slot: 1,
    kind: "signature",
    page: 1,
    rect: [40, 40, 120, 40],
    required: true,
  });

  it.each([
    [1, 1, "1 page · 1 field"],
    [2, 2, "2 pages · 2 fields"],
  ])("%i page(s), %i field(s)", async (pages, fields, text) => {
    pdf.pages = pages;
    render(
      <SigningSetupEditor
        formId="f"
        initial={{
          ...DEFAULT_SETUP,
          fields: Array.from({ length: fields }, (_, i) => field(`f${i}`)),
        }}
        questions={[]}
        templates={[]}
        fillablePdfs={[]}
        allowed
        signerLimit={5}
      />,
    );
    expect(await screen.findByText(new RegExp(`${text}$`))).toBeInTheDocument();
  });
});

describe("the edit link's page (R4-11)", () => {
  it("fills the window, so the app's own background never shows", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const schema = parseFormSchema({
      schemaVersion: 1,
      meta: { title: "T" },
      theme: {
        primaryColor: "#17181C",
        backgroundColor: "#FFFFFF",
        fontFamily: "inter",
        buttonStyle: "rounded",
      },
      questions: [{ ...createQuestion("short_text", 0), id: "q", label: "Name?" }],
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      logic: [],
      variables: [],
      hiddenFields: [],
    });
    const { container } = render(
      <EditFormRuntime
        token="t"
        formId="f"
        versionId="v"
        limitCounts={null}
        compiled={compileFormSchema(schema)}
        answers={{ q: "Priya" }}
        hidden={{}}
        version={1}
        submittedAt="2026-12-27T16:14:00Z"
        locked={[]}
      />,
    );
    expect(container.querySelector(".fc-stage")).toHaveClass("min-h-dvh");
    vi.unstubAllGlobals();
  });
});
