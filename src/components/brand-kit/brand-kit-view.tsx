"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { Copy, Info, Share2, Trash2, Upload, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaQuery } from "@/lib/use-media-query";
import { createClient } from "@/lib/supabase/client";
import {
  addKitFileAction,
  kitUploadUrlAction,
  removeKitFileAction,
  replaceKitFileAction,
  replacePreviewAction,
  setShareAction,
  updateKitFileAction,
} from "@/app/(dashboard)/brand-kit/actions";
import {
  itemMeta,
  MEDIA_KIND_LABEL,
  MEDIA_KINDS,
  SHARE_SCOPE_LABEL,
  SHARE_SCOPES,
  usageLine,
  type KitItem,
  type ShareScope,
} from "@/domains/brand-kit/shared";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_BYTES = 5 * 1024 * 1024;

type Filter = "all" | "shared" | "here";

/** Uploads a picture to the agency's library folder and returns where
 * it went. */
async function uploadToLibrary(
  file: File,
): Promise<{ path: string } | { error: string }> {
  if (!ACCEPTED.includes(file.type))
    return { error: "Use a PNG, JPEG, WebP or GIF image." };
  if (file.size > MAX_BYTES)
    return { error: "That image is over 5 MB. Try a smaller one." };
  const target = await kitUploadUrlAction(file.type).catch(() => null);
  if (!target?.ok) return { error: target?.message ?? "The upload failed. Try again." };
  const { error } = await createClient()
    .storage.from("theme-assets")
    .uploadToSignedUrl(target.path, target.token, file, { contentType: file.type });
  return error ? { error: "The upload failed. Try again." } : { path: target.path };
}

export function BrandKitView({
  items,
  clients,
  canManage,
}: {
  items: KitItem[];
  clients: { id: string; name: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const wide = useMediaQuery("(min-width: 1024px)");

  const shared = items.filter((i) => i.scope !== "none");
  const shown =
    filter === "shared"
      ? shared
      : filter === "here"
        ? items.filter((i) => i.scope === "none")
        : items;
  const logos = shown.filter(
    (i) => i.kind === "file" && (i.file.kind === "logo" || i.file.kind === "favicon"),
  );
  const rest = shown.filter((i) => !logos.includes(i));
  const open = items.find((i) => i.id === openId) ?? null;

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    let added = 0;
    try {
      for (const file of Array.from(files).slice(0, 20)) {
        const result = await uploadToLibrary(file);
        if ("error" in result) {
          toast.error(`${file.name}: ${result.error}`, { duration: 8000 });
          continue;
        }
        const saved = await addKitFileAction(result.path, file.name).catch(() => null);
        if (saved?.ok) added += 1;
        else toast.error(`${file.name}: ${saved?.message ?? "Couldn't add it."}`);
      }
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
    if (added) {
      toast.success(
        added === 1
          ? "Added, and shared with every client workspace."
          : `${added} pictures added, and shared with every client workspace.`,
      );
      router.refresh();
    }
  }

  const panel = open && (
    <ItemPanel
      key={open.id}
      item={open}
      clients={clients}
      canManage={canManage}
      onClose={() => setOpenId(null)}
    />
  );

  return (
    <div className="flex gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[48px]">
              Brand kit
            </h1>
            <p className="text-muted-foreground max-w-[640px] text-[14.5px]">
              Save it once here and use it in every client workspace. Shared items show
              there with a Shared badge.
            </p>
          </div>
          {canManage && (
            <>
              <Button disabled={uploading} onClick={() => fileInput.current?.click()}>
                <Upload /> {uploading ? "Uploading…" : "Upload"}
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPTED.join(",")}
                className="sr-only"
                aria-label="Upload pictures to the brand kit"
                onChange={(e) => void upload(e.target.files)}
              />
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1" role="group" aria-label="Show">
            {(
              [
                ["all", `All · ${items.length}`],
                ["shared", `Shared · ${shared.length}`],
                ["here", `Only here · ${items.length - shared.length}`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={cn(
                  "fc-focus h-8 rounded-full px-3 text-[13px] font-semibold",
                  filter === id ? "bg-foreground text-background" : "hover:bg-hover-wash",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-muted-foreground text-[12.5px]">
            Counts toward your shared storage once, however many clients use it
          </p>
        </div>
        {items.length === 0 ? (
          <div className="border-border flex flex-col gap-1 rounded-[14px] border border-dashed p-6 text-[14px]">
            <b>Nothing in the brand kit yet.</b>
            <span className="text-muted-foreground">
              Upload your logos and pictures here. Brand themes you save in this workspace
              join it too, and templates join when you share them with clients.
            </span>
          </div>
        ) : (
          <>
            <Section
              title="Logos and favicons"
              items={logos}
              openId={openId}
              onOpen={setOpenId}
            />
            <Section
              title="Backgrounds, themes and templates"
              items={rest}
              openId={openId}
              onOpen={setOpenId}
            />
          </>
        )}
      </div>
      {wide ? (
        open && (
          <aside
            aria-label={open.name}
            className="border-border bg-card sticky top-4 flex max-h-[calc(100vh-2rem)] w-[330px] shrink-0 flex-col self-start overflow-y-auto rounded-[16px] border"
          >
            {panel}
          </aside>
        )
      ) : (
        <BottomSheet
          open={Boolean(open)}
          onOpenChange={(v) => !v && setOpenId(null)}
          title={open?.name ?? ""}
        >
          {panel}
        </BottomSheet>
      )}
    </div>
  );
}

function Section({
  title,
  items,
  openId,
  onOpen,
}: {
  title: string;
  items: KitItem[];
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2.5" aria-label={title}>
      <h2 className="text-[17px] font-bold">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={openId === item.id}
            onClick={() => onOpen(item.id)}
            className={cn(
              "fc-focus bg-card flex flex-col overflow-hidden rounded-[14px] border text-left",
              openId === item.id
                ? "border-foreground ring-foreground ring-1"
                : "border-border",
            )}
          >
            <span className="bg-muted relative grid h-[96px] place-items-center overflow-hidden">
              <Preview item={item} />
              <ScopeBadge scope={item.scope} />
            </span>
            <span className="flex flex-col gap-0.5 px-2.5 py-2">
              <b className="truncate text-[13px]">{item.name}</b>
              <span className="text-muted-foreground truncate text-[12px]">
                {itemMeta(item)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ScopeBadge({ scope }: { scope: ShareScope }) {
  return scope === "none" ? (
    <span className="bg-card border-border absolute top-2 left-2 rounded-full border px-2 py-px text-[11px] font-bold">
      Only here
    </span>
  ) : (
    <span className="bg-foreground text-background absolute top-2 left-2 flex items-center gap-1 rounded-full px-2 py-px text-[11px] font-bold">
      <Share2 className="size-3" aria-hidden /> Shared
    </span>
  );
}

function Preview({ item, large = false }: { item: KitItem; large?: boolean }) {
  if (item.kind === "file") {
    return item.file.kind === "background" ? (
      // eslint-disable-next-line @next/next/no-img-element -- workspace storage URL
      <img
        src={item.file.url}
        alt=""
        className="absolute inset-0 size-full object-cover"
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- workspace storage URL
      <img
        src={item.file.url}
        alt=""
        className={cn(
          "max-w-[80%] object-contain",
          large ? "max-h-[96px]" : "max-h-[60px]",
        )}
      />
    );
  }
  if (item.kind === "theme") {
    const t = item.theme;
    return (
      <span className="flex gap-1.5" aria-hidden>
        {[t.backgroundColor, t.primaryColor, t.textColor ?? "#17181c"].map((c, i) => (
          <span
            key={i}
            className="border-border h-9 w-6 rounded-[6px] border"
            style={{ background: c }}
          />
        ))}
      </span>
    );
  }
  return (
    <span className="bg-card border-border grid size-10 place-items-center rounded-[8px] border">
      <Copy className="size-4" aria-hidden />
    </span>
  );
}

function ItemPanel({
  item,
  clients,
  canManage,
  onClose,
}: {
  item: KitItem;
  clients: { id: string; name: string }[];
  canManage: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [scope, setScope] = useState<ShareScope>(item.scope);
  const [chosen, setChosen] = useState<string[]>(item.sharedWith);
  const [name, setName] = useState(item.name);
  const [replacing, setReplacing] = useState(false);

  function share(next: ShareScope, ids: string[]) {
    // "Chosen clients" with nobody ticked yet waits for a tick.
    if (next === "chosen" && ids.length === 0) return;
    start(async () => {
      const result = await setShareAction(item.id, next, ids).catch(() => null);
      if (result?.ok) {
        toast.success(
          next === "none"
            ? "Only this workspace sees it now. Forms already using it keep working."
            : next === "all"
              ? "Every client workspace can use it."
              : `Shared with ${ids.length} client${ids.length === 1 ? "" : "s"}.`,
        );
        router.refresh();
      } else toast.error(result?.message ?? "Couldn't change it. Try again.");
    });
  }

  return (
    <div className="flex flex-col">
      <div className="border-border hidden items-center justify-between gap-2 border-b px-4 py-3 lg:flex">
        <b className="truncate text-[15px]">{item.name}</b>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="fc-focus border-border grid size-8 place-items-center rounded-full border"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-col gap-4 p-4">
        <div className="bg-muted relative grid h-[120px] place-items-center overflow-hidden rounded-[12px]">
          <Preview item={item} large />
        </div>
        {item.kind === "file" && canManage && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              Name
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  if (name.trim() && name.trim() !== item.name) {
                    start(async () => {
                      const r = await updateKitFileAction(item.refId, { name });
                      if (r.ok) router.refresh();
                      else toast.error(r.message);
                    });
                  }
                }}
                className="h-9 font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              What it is
              <select
                value={item.file.kind}
                disabled={pending}
                onChange={(e) =>
                  start(async () => {
                    const r = await updateKitFileAction(item.refId, {
                      kind: e.target.value,
                    });
                    if (r.ok) router.refresh();
                    else toast.error(r.message);
                  })
                }
                className="border-input bg-background h-9 rounded-md border px-2 text-[14px] font-normal"
              >
                {MEDIA_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {MEDIA_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <fieldset className="flex flex-col gap-2" disabled={!canManage || pending}>
          <legend className="mb-2 text-[13.5px] font-semibold">Share with</legend>
          <div role="radiogroup" aria-label="Share with" className="flex flex-col gap-2">
            {SHARE_SCOPES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scope === s}
                disabled={
                  !canManage || pending || (s === "chosen" && clients.length === 0)
                }
                onClick={() => {
                  setScope(s);
                  share(s, s === "chosen" ? chosen : []);
                }}
                className={cn(
                  "fc-focus flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-[14px] disabled:opacity-60",
                  scope === s
                    ? "border-foreground bg-accent ring-foreground ring-1"
                    : "border-input",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0 rounded-full border",
                    scope === s ? "border-foreground border-[5px]" : "border-input",
                  )}
                />
                {SHARE_SCOPE_LABEL[s]}
              </button>
            ))}
          </div>
          {scope === "chosen" && (
            <div className="border-border flex max-h-[220px] flex-col gap-1.5 overflow-y-auto rounded-[10px] border p-2.5">
              {clients.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-[13.5px]">
                  <Checkbox
                    checked={chosen.includes(c.id)}
                    onCheckedChange={(on) => {
                      const next = on
                        ? [...chosen, c.id]
                        : chosen.filter((id) => id !== c.id);
                      setChosen(next);
                      share("chosen", next);
                    }}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <p className="text-muted-foreground text-[13px]">{usageLine(item.usage)}</p>
        <p className="bg-muted flex gap-2 rounded-[10px] p-3 text-[12.5px] leading-snug">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Clients can pick shared items but can&apos;t change or delete them. If you stop
          sharing, forms already using it keep working.
        </p>
        {item.kind === "file" && canManage && (
          <div className="flex flex-col gap-2">
            <Button variant="outline" onClick={() => setReplacing(true)}>
              <Upload /> Replace file everywhere
            </Button>
            <RemoveButton
              itemId={item.id}
              name={item.name}
              forms={item.usage.forms}
              onDone={onClose}
            />
            <ReplaceDialog
              open={replacing}
              onOpenChange={setReplacing}
              itemId={item.id}
              name={item.name}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function RemoveButton({
  itemId,
  name,
  forms,
  onDone,
}: {
  itemId: string;
  name: string;
  forms: number;
  onDone: () => void;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        variant="ghost"
        className="text-destructive"
        onClick={() => setConfirm(true)}
      >
        <Trash2 /> Remove from brand kit
      </Button>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Remove “{name}”?</DialogTitle>
            <DialogDescription>
              It leaves the brand kit and the client libraries.
              {forms > 0
                ? ` The ${forms} form${forms === 1 ? "" : "s"} using it keep showing it.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await removeKitFileAction(itemId).catch(() => null);
                  if (r?.ok) {
                    setConfirm(false);
                    onDone();
                    router.refresh();
                  } else toast.error(r?.message ?? "Couldn't remove it.");
                })
              }
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Replace file everywhere": a new picture in this one's place, in every
 * form, theme and template across the agency. */
function ReplaceDialog({
  open,
  onOpenChange,
  itemId,
  name,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  name: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[480px]">
        {open && (
          <ReplaceBody
            itemId={itemId}
            name={name}
            onOpenChange={onOpenChange}
            onBusy={setBusy}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReplaceBody({
  onOpenChange,
  onBusy,
  itemId,
  name,
}: {
  onOpenChange: (open: boolean) => void;
  onBusy: (busy: boolean) => void;
  itemId: string;
  name: string;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<{
    forms: number;
    clean: number;
    workspaces: string[];
  } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [publishAll, setPublishAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    replacePreviewAction(itemId)
      .then((r) => live && r.ok && setPreview(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [itemId]);

  const where = useMemo(
    () =>
      preview
        ? usageLine({ forms: preview.forms, workspaces: preview.workspaces })
        : "Checking where it's used…",
    [preview],
  );

  async function replace() {
    if (!file) return;
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      const up = await uploadToLibrary(file);
      if ("error" in up) {
        setError(up.error);
        return;
      }
      const r = await replaceKitFileAction(itemId, up.path, publishAll).catch(() => null);
      if (!r?.ok) {
        setError(r?.message ?? "Couldn't replace it. Try again.");
        return;
      }
      toast.success(
        r.published
          ? `Replaced in ${r.changed} form${r.changed === 1 ? "" : "s"}; ${r.published} published.` +
              (r.notPublished ? ` ${r.notPublished} wait for their next publish.` : "")
          : `Replaced in ${r.changed} form${r.changed === 1 ? "" : "s"}. Each shows it from its next publish.`,
        { duration: 8000 },
      );
      onOpenChange(false);
      router.refresh();
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Replace “{name}” everywhere</DialogTitle>
        <DialogDescription>
          The new file takes its place in every form, theme and template across your
          clients. {where}
        </DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
        New file
        <input
          type="file"
          accept={ACCEPTED.join(",")}
          disabled={busy}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-[13px] font-normal"
        />
      </label>
      {preview && preview.forms > 0 && (
        <label className="flex items-start gap-2.5 text-[13.5px]">
          <Checkbox
            checked={publishAll}
            disabled={busy || preview.clean === 0}
            onCheckedChange={(v) => setPublishAll(v === true)}
            className="mt-0.5"
          />
          <span className="flex flex-col gap-0.5">
            <b>Publish them all now</b>
            <span className="text-muted-foreground text-[12.5px]">
              {preview.clean === preview.forms
                ? "None of them have other unpublished changes."
                : `${preview.clean} of ${preview.forms} can go live now. The others have other unpublished changes, so they show it from their next publish.`}
            </span>
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-destructive text-[13px]">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button disabled={!file || busy} onClick={() => void replace()}>
          {busy ? "Replacing…" : "Replace everywhere"}
        </Button>
      </DialogFooter>
    </>
  );
}
