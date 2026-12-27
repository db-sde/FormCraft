"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Code2,
  GripVertical,
  Image as ImageIcon,
  Link2,
  Minus,
  Plus,
  Trash2,
  Type,
  Video,
} from "lucide-react";
import {
  EMBED_PROVIDERS,
  EMBED_SPECS,
  EMBED_UNSUPPORTED,
  embedKey,
  embedPageUrl,
  isPending,
  parseEmbedUrl,
  type EmbedProvider,
} from "@/domains/forms/embeds";
import {
  MAX_BLOCK_TEXT,
  MAX_CONTENT_BLOCKS,
  type ContentBlockV1,
} from "@/domains/forms/schema/v1";
import { embedLinkAction } from "@/app/(form)/forms/[id]/asset-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { ImageUploadField } from "./image-upload-field";
import { HtmlBlockFields, useHtmlBlockBuilder } from "./html-block-settings";
import { PANEL_INPUT, PanelField, PanelNote, SectionHead, Segmented } from "./panel-ui";

type Kind = ContentBlockV1["kind"];
type EmbedBlock = Extract<ContentBlockV1, { kind: "embed" }>;

export const BLOCKS_SECTION_ID = "panel-blocks";

function blockId(): string {
  return `blk_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

/** "Text · "Here are last weekend's…"", "Instagram post", "Divider". */
export function blockTitle(block: ContentBlockV1): string {
  switch (block.kind) {
    case "text": {
      const first =
        block.text
          .replace(/[*_#[\]()-]/g, "")
          .trim()
          .split("\n")[0] ?? "";
      return first
        ? `Text · "${first.length > 28 ? `${first.slice(0, 28)}…` : first}"`
        : "Text";
    }
    case "image":
      return block.alt.trim() ? `Image · ${block.alt.trim().slice(0, 30)}` : "Image";
    case "embed": {
      const spec = EMBED_SPECS[block.provider];
      return block.embedId ? `${spec.name} ${spec.noun}` : "Media from a link";
    }
    case "divider":
      return "Divider";
    case "html":
      return "HTML block";
  }
}

const ICONS: Record<Kind, typeof Type> = {
  text: Type,
  image: ImageIcon,
  embed: Video,
  divider: Minus,
  html: Code2,
};

/**
 * "Under the title" (P1 spec 13, screen media-01): up to six blocks of
 * text, pictures, media from a link and dividers between the title and
 * the answers, in the order listed (drag to reorder). The selected
 * block's settings show below the list.
 */
export function ContentBlocksSettings({
  blocks,
  onChange,
  workspaceId,
  formId,
  mediaNote,
  unavailable,
}: {
  blocks: ContentBlockV1[] | undefined;
  onChange: (blocks: ContentBlockV1[] | undefined) => void;
  workspaceId?: string;
  formId?: string;
  /** Shown under "Media from a link" (endings: "Needs Pro"). */
  mediaNote?: string;
  /** Keys (embedKey) of linked posts the checks found gone. */
  unavailable?: ReadonlySet<string>;
}) {
  const list = blocks ?? [];
  const htmlBlocks = useHtmlBlockBuilder();
  const [selected, setSelected] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const current = list.find((b) => b.id === selected) ?? null;
  const full = list.length >= MAX_CONTENT_BLOCKS;

  function commit(next: ContentBlockV1[]) {
    onChange(next.length ? next : undefined);
  }
  function add(kind: Kind) {
    if (full) return;
    const id = blockId();
    const block: ContentBlockV1 =
      kind === "text"
        ? { id, kind, text: "" }
        : kind === "image"
          ? { id, kind, url: "", alt: "", fit: "width" }
          : kind === "embed"
            ? { id, kind, provider: "youtube", embedId: "", size: "width", preview: {} }
            : kind === "html"
              ? {
                  id,
                  kind,
                  code: "",
                  height: { mode: "auto" },
                  showOnPhones: true,
                  answersIn: [],
                }
              : { id, kind };
    commit([...list, block]);
    setSelected(kind === "divider" ? null : id);
  }
  function update(next: ContentBlockV1) {
    commit(list.map((b) => (b.id === next.id ? next : b)));
  }
  function remove(id: string) {
    commit(list.filter((b) => b.id !== id));
    if (selected === id) setSelected(null);
  }
  function move(from: number, to: number) {
    if (from === to) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    commit(next);
  }

  return (
    <>
      <div id={BLOCKS_SECTION_ID} className="col-span-full scroll-mt-4">
        <SectionHead>Under the title</SectionHead>
      </div>
      {list.length > 0 && (
        <ul
          aria-label="Blocks under the title"
          className="col-span-full flex flex-col gap-1.5"
        >
          {list.map((block, index) => {
            const Icon = ICONS[block.kind];
            const broken =
              block.kind === "embed" &&
              !!block.embedId &&
              unavailable?.has(embedKey(block.provider, block.embedId));
            return (
              <li
                key={block.id}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  if (overIndex !== index) setOverIndex(index);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null) move(dragIndex, index);
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                className={cn(
                  "bg-card flex items-center gap-1 rounded-[8px] border pe-1",
                  selected === block.id
                    ? "border-ink shadow-[0_0_0_1px_var(--ink)]"
                    : "border-input",
                  dragIndex !== null &&
                    overIndex === index &&
                    dragIndex !== index &&
                    "shadow-[inset_0_3px_0_var(--primary)]",
                  dragIndex === index && "opacity-50",
                )}
              >
                <span
                  draggable
                  onDragStart={(e) => {
                    setDragIndex(index);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  aria-hidden
                  className="text-subtle-foreground cursor-grab ps-2 max-lg:hidden"
                >
                  <GripVertical className="size-3.5" />
                </span>
                <button
                  type="button"
                  aria-expanded={
                    block.kind === "divider" ? undefined : selected === block.id
                  }
                  onClick={() =>
                    setSelected(
                      block.kind === "divider" || selected === block.id ? null : block.id,
                    )
                  }
                  onKeyDown={(e) => {
                    // Alt+arrows move it, for keyboards (drag is mouse only).
                    if (!e.altKey) return;
                    if (e.key === "ArrowUp" && index > 0) {
                      e.preventDefault();
                      move(index, index - 1);
                    } else if (e.key === "ArrowDown" && index < list.length - 1) {
                      e.preventDefault();
                      move(index, index + 1);
                    }
                  }}
                  className="fc-focus flex min-h-[38px] min-w-0 flex-1 items-center gap-2 rounded-[6px] px-2 text-start text-[13px] max-md:min-h-11"
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{blockTitle(block)}</span>
                  {broken && (
                    <span className="text-destructive ms-auto inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
                      <AlertTriangle aria-hidden className="size-3.5" />
                      Not available
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${blockTitle(block)}`}
                  onClick={() => remove(block.id)}
                  className="fc-focus hover:bg-hover-wash grid size-7 shrink-0 place-items-center rounded-sm max-md:size-11"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="col-span-full flex flex-col gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={full}
            className="fc-focus border-input hover:bg-hover-wash flex h-[38px] items-center justify-center gap-1.5 rounded-[8px] border border-dashed text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 max-md:h-11"
          >
            <Plus aria-hidden className="size-3.5" />
            Add under the title
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel className="text-muted-foreground text-[11px] font-bold tracking-[0.08em] uppercase">
              Add under the title
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => add("text")}>
              <Type aria-hidden className="size-4" /> Text
            </DropdownMenuItem>
            {workspaceId && formId && (
              <DropdownMenuItem onSelect={() => add("image")}>
                <ImageIcon aria-hidden className="size-4" /> Image
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => add("embed")}>
              <Video aria-hidden className="size-4" />
              <span className="flex flex-col">
                Media from a link
                {mediaNote && (
                  <span className="text-muted-foreground text-xs">{mediaNote}</span>
                )}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add("divider")}>
              <Minus aria-hidden className="size-4" /> Divider
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add("html")}>
              <Code2 aria-hidden className="size-4" />
              <span className="flex flex-col">
                HTML block
                <span className="text-muted-foreground text-xs">
                  {htmlBlocks.allowed
                    ? "Your own HTML, CSS and JavaScript"
                    : "Business and up"}
                </span>
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="text-muted-foreground text-xs">
          {full
            ? `Up to ${MAX_CONTENT_BLOCKS} blocks. Remove one to add another.`
            : "Text, pictures and media between the title and the answers."}
        </span>
      </div>
      {current?.kind === "text" && <TextBlockFields block={current} onChange={update} />}
      {current?.kind === "image" && workspaceId && formId && (
        <ImageBlockFields
          block={current}
          onChange={update}
          workspaceId={workspaceId}
          formId={formId}
        />
      )}
      {current?.kind === "html" && (
        <HtmlBlockFields key={current.id} block={current} onChange={update} />
      )}
      {current?.kind === "embed" && (
        <EmbedBlockFields
          key={current.id}
          block={current}
          onChange={update}
          mediaNote={mediaNote}
          broken={
            !!current.embedId &&
            !!unavailable?.has(embedKey(current.provider, current.embedId))
          }
        />
      )}
    </>
  );
}

function TextBlockFields({
  block,
  onChange,
}: {
  block: Extract<ContentBlockV1, { kind: "text" }>;
  onChange: (block: ContentBlockV1) => void;
}) {
  return (
    <PanelField
      label="Text"
      hint={`**bold**, *italic*, [a link](https://…) and "- " for a list. Pipe answers with @. ${block.text.length}/${MAX_BLOCK_TEXT}`}
    >
      <Textarea
        value={block.text}
        maxLength={MAX_BLOCK_TEXT}
        rows={5}
        placeholder="Here are last weekend's highlights. Have a look before you rate it."
        onChange={(e) => onChange({ ...block, text: e.target.value })}
        className="text-sm"
      />
    </PanelField>
  );
}

function ImageBlockFields({
  block,
  onChange,
  workspaceId,
  formId,
}: {
  block: Extract<ContentBlockV1, { kind: "image" }>;
  onChange: (block: ContentBlockV1) => void;
  workspaceId: string;
  formId: string;
}) {
  return (
    <>
      <ImageUploadField
        label="Image"
        noun="an image"
        workspaceId={workspaceId}
        formId={formId}
        value={block.url || undefined}
        onChange={(url) => onChange({ ...block, url: url ?? "" })}
      />
      <PanelField
        label="Alt text"
        hint={
          block.alt.trim()
            ? "Read by screen readers."
            : "Required: what the picture shows."
        }
      >
        <Input
          className={PANEL_INPUT}
          value={block.alt}
          maxLength={300}
          placeholder="What the picture shows"
          onChange={(e) => onChange({ ...block, alt: e.target.value })}
        />
      </PanelField>
      <Segmented
        label="Fit"
        value={block.fit}
        options={[
          { value: "width", label: "Question width" },
          { value: "original", label: "Original size" },
        ]}
        onChange={(fit) => onChange({ ...block, fit })}
      />
    </>
  );
}

/** A short form of a block's link, for the box. */
function shownLink(block: EmbedBlock): string {
  return block.embedId
    ? embedPageUrl(block.provider, block.embedId).replace(/^https:\/\/(www\.)?/, "")
    : "";
}

function EmbedBlockFields({
  block,
  onChange,
  mediaNote,
  broken,
}: {
  block: EmbedBlock;
  onChange: (block: ContentBlockV1) => void;
  mediaNote?: string;
  broken: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What adding the link just found; otherwise the daily check's flag.
  const [checkedGone, setGone] = useState<boolean | null>(null);
  const gone = checkedGone ?? broken;
  const shown = draft ?? shownLink(block);
  const found = !!block.embedId && !error;
  const typed = draft !== null ? parseEmbedUrl(draft) : null;
  const highlight: EmbedProvider | null = typed
    ? typed.provider
    : block.embedId
      ? block.provider
      : null;

  async function apply(text: string) {
    if (!text.trim()) return;
    const parsed = parseEmbedUrl(text);
    if (!parsed) {
      setError(EMBED_UNSUPPORTED);
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const result = await embedLinkAction(text).catch(() => null);
      if (!result) {
        setError("Couldn't add the link. Try again.");
        return;
      }
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDraft(null);
      setGone(result.unavailable);
      onChange({
        ...block,
        provider: result.provider,
        embedId: result.embedId,
        preview: result.preview,
      });
    } finally {
      setChecking(false);
    }
  }

  const spec = block.embedId ? EMBED_SPECS[block.provider] : null;
  return (
    <>
      <PanelField label="Link">
        <div className="relative">
          <Link2
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2"
          />
          <Input
            className={cn(PANEL_INPUT, "ps-8 font-mono text-[13px]")}
            value={shown}
            placeholder="Paste a link to a post, video or track"
            aria-invalid={!!error}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (text) {
                e.preventDefault();
                setDraft(text);
                void apply(text);
              }
            }}
            onBlur={() => {
              if (draft !== null && draft.trim()) void apply(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && draft !== null) {
                e.preventDefault();
                void apply(draft);
              }
            }}
          />
        </div>
      </PanelField>
      <div className="col-span-full -mt-1 text-xs" aria-live="polite">
        {checking ? (
          <span className="text-muted-foreground">Checking the link…</span>
        ) : error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : gone && spec ? (
          <span className="text-destructive">
            This post isn&apos;t available on {spec.name}. It may be private or deleted.
          </span>
        ) : found && spec ? (
          <span className="text-[var(--success-fg,#15803d)]">
            {spec.name} {spec.noun} found
            {block.preview.author ? ` · ${block.preview.author}` : ""}
          </span>
        ) : typed && isPending(typed) ? (
          <span className="text-muted-foreground">
            {EMBED_SPECS[typed.provider].name} short link: we&apos;ll follow it.
          </span>
        ) : null}
      </div>
      <div className="col-span-full flex flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">Works with these 17 services</span>
        <ul className="flex flex-wrap gap-1.5" aria-label="Supported services">
          {EMBED_PROVIDERS.map((p) => (
            <li
              key={p}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-semibold",
                highlight === p
                  ? "bg-foreground text-background"
                  : "bg-muted text-foreground",
              )}
            >
              {EMBED_SPECS[p].name}
            </li>
          ))}
        </ul>
      </div>
      <Segmented
        label="Size"
        value={block.size}
        options={[
          { value: "width", label: "Fit the question width" },
          { value: "small", label: "Small (320 px)" },
        ]}
        onChange={(size) => onChange({ ...block, size })}
      />
      {mediaNote && <PanelNote>{mediaNote}</PanelNote>}
      <PanelNote>
        Nothing loads from {spec?.name ?? "the service"} until the respondent taps it.
        Until then they see a preview we keep on our own server.
      </PanelNote>
    </>
  );
}
