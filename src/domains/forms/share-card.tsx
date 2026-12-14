import "server-only";
import { ImageResponse } from "next/og";
import { stageTextColor } from "@/components/runtime/stage-theme";
import type { ThemeV1 } from "./schema/v1";

/** Who signs the card: Haikuform's seal (Free, or a paid form with its
 * badge switched on), an agency's own mark (white-label) or nothing. */
export type ShareCardMark =
  { kind: "haikuform" } | { kind: "agency"; image: string } | { kind: "none" };

/**
 * The link preview image (developer spec item 1; growth flywheel v1,
 * part 3, screen 04b): 1200 × 630, a bar in the creator's colour along
 * the top, their logo, the form's title and a line such as "18 January ·
 * 4 questions · about 1 minute". Made at publish and stored with the
 * version, never per request. Images are passed in as data URLs, already
 * fetched (cardImage), so the renderer never fetches anything itself.
 */
export async function renderShareCard(input: {
  title: string;
  theme: Pick<ThemeV1, "primaryColor" | "backgroundColor" | "textColor">;
  /** The creator's logo, as a data URL. */
  logo?: string | null;
  details?: string | null;
  mark: ShareCardMark;
}): Promise<Buffer> {
  const hex = /^#[0-9a-fA-F]{6}$/;
  const bg = hex.test(input.theme.backgroundColor)
    ? input.theme.backgroundColor
    : "#ffffff";
  const primary = hex.test(input.theme.primaryColor)
    ? input.theme.primaryColor
    : "#c93a23";
  const theme = { ...input.theme, backgroundColor: bg, primaryColor: primary } as ThemeV1;
  const text = stageTextColor(theme);
  const title = input.title.trim().slice(0, 120) || "Untitled form";
  const response = new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: bg,
        color: text,
      }}
    >
      <div style={{ display: "flex", width: "100%", height: 14, background: primary }} />
      <div
        style={{
          display: "flex",
          flex: 1,
          flexDirection: "column",
          padding: "64px 90px 48px",
        }}
      >
        {input.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG by next/og, not the page
          <img
            src={input.logo}
            alt=""
            height={56}
            style={{ height: 56, maxWidth: 360, objectFit: "contain", marginBottom: 36 }}
          />
        ) : (
          <div style={{ display: "flex", height: 24 }} />
        )}
        <div
          style={{
            display: "flex",
            fontSize: title.length > 60 ? 60 : 76,
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: "-0.03em",
          }}
        >
          {title}
        </div>
        {input.details && (
          <div
            style={{
              display: "flex",
              marginTop: 28,
              fontSize: 32,
              opacity: 0.68,
            }}
          >
            {input.details}
          </div>
        )}
        <div style={{ display: "flex", flex: 1 }} />
        <div
          style={{ display: "flex", justifyContent: "flex-end", alignItems: "center" }}
        >
          {input.mark.kind === "haikuform" && (
            <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 28 }}>
              <svg width="36" height="36" viewBox="0 0 64 64">
                <rect x="2" y="2" width="60" height="60" rx="14" fill="#E2452C" />
                <rect
                  x="14"
                  y="17.5"
                  width="25.71"
                  height="6.5"
                  rx="3.25"
                  fill="#FFFFFF"
                />
                <rect x="14" y="28.75" width="36" height="6.5" rx="3.25" fill="#FFFFFF" />
                <rect x="14" y="40" width="25.71" height="6.5" rx="3.25" fill="#FFFFFF" />
              </svg>
              <span style={{ opacity: 0.6 }}>Made with Haikuform</span>
            </div>
          )}
          {input.mark.kind === "agency" && (
            // eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG by next/og
            <img
              src={input.mark.image}
              alt=""
              height={40}
              style={{ height: 40, maxWidth: 240, objectFit: "contain" }}
            />
          )}
        </div>
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
  return Buffer.from(await response.arrayBuffer());
}

/** "18 January · 4 questions · about 1 minute": the close date when set,
 * the questions people answer and a rough time (about 15 seconds each). */
export function shareCardDetails(input: {
  closesAt: string | null;
  answerable: number;
  timeZone?: string;
}): string | null {
  const parts: string[] = [];
  if (input.closesAt && Number.isFinite(Date.parse(input.closesAt))) {
    parts.push(
      new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "long",
        timeZone: input.timeZone || "UTC",
      }).format(new Date(input.closesAt)),
    );
  }
  if (input.answerable > 0) {
    parts.push(
      `${input.answerable} ${input.answerable === 1 ? "question" : "questions"}`,
    );
    const minutes = Math.max(1, Math.ceil((input.answerable * 15) / 60));
    parts.push(`about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  }
  return parts.length ? parts.join(" · ") : null;
}

/**
 * An image for the card as a data URL: only from this app's own storage
 * (creator uploads), PNG or JPEG, at most 2 MB, within 3 seconds. Null
 * otherwise, and the card goes without it.
 */
export async function cardImage(url: string | null | undefined): Promise<string | null> {
  const storage = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!url || !storage || !url.startsWith(`${storage}/storage/v1/object/public/`)) {
    return null;
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg)$/.test(type.split(";")[0].trim())) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 2 * 1024 * 1024) return null;
    return `data:${type.split(";")[0].trim()};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}
