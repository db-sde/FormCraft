// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { documentHtml, pageLang } from "@/domains/doc-templates/preview-html";
import { DOCUMENT_FAILED, shownDocumentError } from "@/domains/doc-templates/settings";
import { EndingDocuments } from "@/components/runtime/ending-documents";

/**
 * Bug list HF-101: documents from the owner's own templates. The page
 * says which language it is in, owners never see a raw printer error,
 * and the ending page says what happens when a document is late.
 */
describe("the printed page's language", () => {
  it("follows the script most of its letters are in", () => {
    expect(pageLang("<p>Offer for Priya Shah</p>")).toBe("en");
    expect(pageLang("<p>प्रिया शाह यांना नियुक्तीपत्र</p>")).toBe("hi");
    // An English letter with a Hindi name stays English.
    expect(pageLang("<p>Offer letter for प्रिया, dated today</p>")).toBe("en");
    expect(pageLang("<p>مرحبا بكم</p>")).toBe("ar");
  });

  it("goes on the html element, and the template's own lang wins", () => {
    expect(documentHtml("<p>प्रिया शाह</p>")).toContain('<html lang="hi">');
    expect(documentHtml('<html lang="mr"><body>प्रिया</body></html>')).toContain(
      '<html lang="mr">',
    );
    expect(documentHtml("<html><body>प्रिया शाह</body></html>")).toContain(
      '<html lang="hi">',
    );
  });
});

describe("a failed document's message", () => {
  it("hides the technical cause, keeps messages the owner can act on", () => {
    expect(
      shownDocumentError(
        "The PDF printer didn't start: Failed to load external module playwright-core",
      ),
    ).toBe(DOCUMENT_FAILED);
    expect(shownDocumentError("Couldn't store the document: Bucket not found")).toBe(
      DOCUMENT_FAILED,
    );
    expect(shownDocumentError("The uploaded PDF is missing. Upload it again.")).toBe(
      "The uploaded PDF is missing. Upload it again.",
    );
  });
});

describe("the ending page's document", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const reply = (body: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body))),
    );
  const doc = (emailed: boolean) => ({
    id: "11111111-1111-4111-8111-111111111111",
    token: "t",
    buttonText: "Download your document",
    format: "pdf" as const,
    emailed,
  });

  it("says it will be emailed once an attempt has failed", async () => {
    reply({ status: "preparing", retrying: true });
    render(<EndingDocuments documents={[doc(true)]} />);
    expect(await screen.findByText("We couldn't make your document.")).toBeTruthy();
    expect(screen.getByText("We'll email it to you when it's ready.")).toBeTruthy();
    expect(screen.queryByText(/Keep this page open/)).toBeNull();
  });

  it("says to reload when no email will carry it", async () => {
    reply({ status: "preparing", retrying: true });
    render(<EndingDocuments documents={[doc(false)]} />);
    expect(
      await screen.findByText("Reload this page in a few minutes to try again."),
    ).toBeTruthy();
  });

  it("says so when it has failed for good, with no promise", async () => {
    reply({ status: "failed" });
    render(<EndingDocuments documents={[doc(true)]} />);
    expect(await screen.findByText("We couldn't make your document.")).toBeTruthy();
    expect(screen.getByText("Ask whoever sent you this form for a copy.")).toBeTruthy();
  });

  it("keeps preparing on the first try", async () => {
    reply({ status: "preparing" });
    render(<EndingDocuments documents={[doc(true)]} />);
    expect(await screen.findByText("Preparing your document…")).toBeTruthy();
  });
});
