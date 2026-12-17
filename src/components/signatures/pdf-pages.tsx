"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentProxy, PageViewport } from "pdfjs-dist";

/** Loads pdf.js on first use (it's big, and only these pages need it). */
async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  }
  return lib;
}

export type Rect = [number, number, number, number];
export type Box = { left: number; top: number; width: number; height: number };
export type PageTools = {
  /** A PDF rect ([x, y, w, h] from the bottom left) on screen. */
  toBox: (rect: Rect) => Box;
  /** A point on screen (from the page's top left) in PDF points. */
  toPdf: (x: number, y: number) => [number, number];
  scale: number;
};

/**
 * A PDF's pages drawn with pdf.js, full width, each with an overlay for
 * field boxes (e-signatures, P3 spec 28). `onLoad` gets the page count
 * and the response (for headers such as the template's tag fields).
 */
export function PdfPages({
  url,
  onLoad,
  onError,
  overlay,
  maxWidth = 860,
}: {
  url: string;
  onLoad?: (pages: number, response: Response) => void;
  onError?: (message: string) => void;
  overlay: (page: number, tools: PageTools) => ReactNode;
  maxWidth?: number;
}) {
  // Keyed by the URL it came from: a new URL shows "Loading" at once.
  const [loaded, setLoaded] = useState<{
    url: string;
    doc: PDFDocumentProxy | null;
    failed: string | null;
  } | null>(null);
  const doc = loaded?.url === url ? loaded.doc : null;
  const failed = loaded?.url === url ? loaded.failed : null;
  const loadRef = useRef(onLoad);
  const errorRef = useRef(onError);
  useEffect(() => {
    loadRef.current = onLoad;
    errorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.message ?? "The document couldn't be loaded.");
        }
        const data = new Uint8Array(await response.arrayBuffer());
        const lib = await pdfjs();
        const pdf = await lib.getDocument({ data, enableXfa: false }).promise;
        if (cancelled) return;
        setLoaded({ url, doc: pdf, failed: null });
        loadRef.current?.(pdf.numPages, response);
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "The document couldn't be loaded.";
        setLoaded({ url, doc: null, failed: message });
        errorRef.current?.(message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (failed) {
    return (
      <p role="alert" className="text-destructive py-10 text-center text-[14px]">
        {failed}
      </p>
    );
  }
  if (!doc) {
    return (
      <p className="text-muted-foreground py-10 text-center text-[14px]" aria-busy="true">
        Loading the document…
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: doc.numPages }, (_, i) => (
        <PdfPage key={i} doc={doc} page={i + 1} overlay={overlay} maxWidth={maxWidth} />
      ))}
    </div>
  );
}

function PdfPage({
  doc,
  page,
  overlay,
  maxWidth,
}: {
  doc: PDFDocumentProxy;
  page: number;
  overlay: (page: number, tools: PageTools) => ReactNode;
  maxWidth: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [viewport, setViewport] = useState<PageViewport | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.min(maxWidth, Math.floor(entry.contentRect.width))),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxWidth]);

  useEffect(() => {
    if (!width) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      const pdfPage = await doc.getPage(page);
      const base = pdfPage.getViewport({ scale: 1 });
      const vp = pdfPage.getViewport({ scale: width / base.width });
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(vp.width * ratio);
      canvas.height = Math.floor(vp.height * ratio);
      canvas.style.width = `${Math.floor(vp.width)}px`;
      canvas.style.height = `${Math.floor(vp.height)}px`;
      const context = canvas.getContext("2d");
      if (!context) return;
      task = pdfPage.render({
        canvas,
        canvasContext: context,
        viewport: vp,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      setViewport(vp);
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, width]);

  const tools: PageTools | null = viewport
    ? {
        scale: viewport.scale,
        toBox: ([x, y, w, h]) => {
          const [ax, ay] = viewport.convertToViewportPoint(x, y) as [number, number];
          const [bx, by] = viewport.convertToViewportPoint(x + w, y + h) as [
            number,
            number,
          ];
          return {
            left: Math.min(ax, bx),
            top: Math.min(ay, by),
            width: Math.abs(bx - ax),
            height: Math.abs(by - ay),
          };
        },
        toPdf: (x, y) => {
          const [px, py] = viewport.convertToPdfPoint(x, y) as [number, number];
          return [Math.round(px * 100) / 100, Math.round(py * 100) / 100];
        },
      }
    : null;

  return (
    <div ref={wrapRef} className="w-full">
      <div
        className="relative mx-auto w-fit shadow-sm"
        data-testid="sign-page"
        data-page={page}
      >
        <canvas ref={canvasRef} className="block bg-white" />
        {tools && overlay(page, tools)}
      </div>
    </div>
  );
}
