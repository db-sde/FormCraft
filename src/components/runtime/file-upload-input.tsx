"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, FileCheck, FileX, Images, Upload, X } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  describeAcceptedTypes,
  precheckUpload,
  uploadRefusalMessage,
} from "@/domains/uploads/precheck";
import { canShrink, shrinkPhoto } from "@/domains/uploads/shrink";
import { cn } from "cn";
import { StageError } from "./stage";
import { beginPendingSave } from "./pending-saves";
import { useUploadNames } from "./upload-names";
import { useEncryptedQuestions } from "./encrypted-questions";
import { encryptFile } from "@/domains/encryption/crypto";
import { ENCRYPTED_FILE_MAX_BYTES } from "@/domains/encryption/limits";

const UPLOAD_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "820 KB", "3.4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

type Sent = { ok: boolean; aborted?: boolean; body: unknown };

/** POSTs with upload progress (fetch can't report it), and can be cancelled. */
function sendWithProgress(
  url: string,
  body: FormData,
  onProgress: (percent: number) => void,
  holder: { current: XMLHttpRequest | null },
): Promise<Sent> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    holder.current = xhr;
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText);
      } catch {
        parsed = null;
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, body: parsed });
    };
    xhr.onerror = () => resolve({ ok: false, body: null });
    xhr.onabort = () => resolve({ ok: false, aborted: true, body: null });
    xhr.send(body);
  });
}

type Chosen = { name: string; size?: number; preview?: string };

/**
 * File upload (question types §5): empty, dragging over, uploading (real
 * progress, Cancel), done (thumbnail or icon, name, size, Replace,
 * Remove), too big and wrong type. Type and size are checked here before
 * anything is sent; the server checks again. On a phone, "Take a photo"
 * and "Choose from photos" sit under the drop zone when images are
 * allowed. Large photos are shrunk first unless the creator turned that
 * off. Progress is announced at 25% steps.
 */
export function FileUploadInput({
  question,
  value,
  onChange,
  getResponseId,
}: {
  question: Extract<QuestionV1, { type: "file_upload" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  getResponseId?: () => Promise<string>;
}) {
  const settings = question.settings;
  // After a refresh the answer is just the upload's id (the browser
  // doesn't have the file any more), so never show that as a "name".
  const [chosen, setChosen] = useState<Chosen | null>(
    typeof value === "string" && value && !UPLOAD_ID_PATTERN.test(value)
      ? { name: value }
      : null,
  );
  const hasStoredFile = typeof value === "string" && value.length > 0;
  const [status, setStatus] = useState<"idle" | "uploading" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [refusedName, setRefusedName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const uploadNames = useUploadNames();
  const encrypted = useEncryptedQuestions();
  const xhr = useRef<XMLHttpRequest | null>(null);
  const quarter = useRef(0);
  const accepted = describeAcceptedTypes(settings.acceptedMimeTypes);
  const imagesAllowed = settings.acceptedMimeTypes.some(
    (t) => t === "image/*" || t.startsWith("image/"),
  );
  // Never "up to 0 MB" while the builder's field holds a value it will
  // refuse (QA run 20): the hint shows a size only once it's a real one.
  const sizeMb = settings.maxSizeMb;
  const limits = sizeMb >= 1 ? `${accepted} · up to ${sizeMb} MB` : accepted;

  // A thumbnail's object URL is let go once it's no longer shown.
  const preview = chosen?.preview;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => () => xhr.current?.abort(), []);

  function refuse(name: string, message: string) {
    setRefusedName(name);
    setErrorMessage(message);
    setStatus("error");
    // The error itself is role="alert"; saying it twice would repeat it.
    setAnnouncement("");
    if (!hasStoredFile) onChange(undefined);
  }

  async function handleFile(picked: File | undefined) {
    if (!picked) return;
    let file = picked;
    const maxBytes = sizeMb * 1024 * 1024;
    if (
      settings.shrinkLargePhotos !== false &&
      sizeMb >= 1 &&
      picked.size > maxBytes &&
      canShrink(picked.type) &&
      imagesAllowed
    ) {
      setAnnouncement(`Making ${picked.name} smaller…`);
      file = (await shrinkPhoto(picked, maxBytes)) ?? picked;
    }
    // A refused file's name isn't shown as if it were chosen (QA FC15-35):
    // the field keeps what it held before.
    const refused = precheckUpload(file, settings);
    if (refused) {
      refuse(picked.name, refused);
      return;
    }
    // Encrypted forms (P3 spec 38): at most 25 MB, encrypted here.
    const encrypting = !!getResponseId && !!encrypted?.ids.has(question.id);
    if (encrypting && file.size > ENCRYPTED_FILE_MAX_BYTES) {
      refuse(picked.name, "Encrypted files can be up to 25 MB.");
      return;
    }
    const before = chosen;
    const next: Chosen = {
      name: file.name,
      size: file.size,
      preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
    };
    setChosen(next);
    setRefusedName(null);

    if (!getResponseId) {
      // Preview mode: no network calls at all (see FormRuntime's module
      // doc) — just reflect the filename so validation behaves sensibly.
      onChange(file.name);
      return;
    }

    setStatus("uploading");
    setProgress(0);
    quarter.current = 0;
    setAnnouncement("Upload started");
    // Moving on waits for the upload ("Still uploading…"), rather than
    // calling the question unanswered meanwhile (QA FC5-10).
    const endPending = beginPendingSave();
    try {
      const responseId = await getResponseId();
      const body = new FormData();
      // Encrypted forms (P3 spec 38): only ciphertext leaves this device;
      // its key goes inside the encrypted answers at submit.
      const sealed = encrypting ? await encryptFile(await file.arrayBuffer()) : null;
      if (sealed) {
        body.set(
          "file",
          new File([sealed.ciphertext], "encrypted.bin", {
            type: "application/octet-stream",
          }),
        );
      } else {
        body.set("file", file);
      }
      const sent = await sendWithProgress(
        `/api/responses/${responseId}/uploads/${question.id}`,
        body,
        (percent) => {
          setProgress(percent);
          const step = Math.floor(percent / 25) * 25;
          if (step > quarter.current && step < 100) {
            quarter.current = step;
            setAnnouncement(`${step}% uploaded`);
          }
        },
        xhr,
      );
      if (sent.aborted) {
        setStatus("idle");
        setChosen(hasStoredFile ? before : null);
        setAnnouncement("Upload cancelled");
        return;
      }
      const result = sent.body as { uploadId?: string; error?: { code?: string } } | null;
      if (!sent.ok || !result?.uploadId) {
        // Keep an earlier successful upload as the answer; only a field
        // with nothing valid in it goes back to empty.
        setChosen(hasStoredFile ? before : null);
        refuse(file.name, uploadRefusalMessage(result?.error?.code, settings));
        return;
      }
      uploadNames?.set(result.uploadId, file.name);
      if (sealed) {
        encrypted?.files.set(result.uploadId, {
          key: sealed.key,
          iv: sealed.iv,
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
        });
      }
      setStatus("idle");
      setAnnouncement("Upload complete");
      // The answer value is the upload reference id, never the raw file
      // or a public URL — see docs/api.md.
      onChange(result.uploadId);
    } catch {
      setChosen(hasStoredFile ? before : null);
      refuse(file.name, uploadRefusalMessage(undefined, settings));
    } finally {
      xhr.current = null;
      endPending();
    }
  }

  /** A hidden file input; `capture` asks a phone for its camera. */
  const picker = (accept: string, capture?: "environment") => (
    <input
      type="file"
      accept={accept}
      capture={capture}
      className="sr-only"
      disabled={status === "uploading"}
      onChange={(e) => {
        void handleFile(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  const allTypes = settings.acceptedMimeTypes.join(",");
  const live = (
    <p aria-live="polite" className="sr-only">
      {announcement}
    </p>
  );

  if (status === "uploading" && chosen) {
    return (
      <div className="flex max-w-(--st-tile-max) flex-col gap-2.5 rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) p-4">
        <div className="flex items-center justify-between gap-3 text-[14.5px]">
          <span className="min-w-0 truncate font-semibold">{chosen.name}</span>
          <span className="shrink-0 text-[13px] text-(--st-muted) tabular-nums">
            {progress}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`Uploading ${chosen.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 overflow-hidden rounded-full bg-(--st-line)"
        >
          <div
            className="h-full rounded-full bg-(--st-primary) transition-[width] duration-200"
            style={{ width: `${Math.max(4, progress)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-(--st-muted)">
            {chosen.size ? `${formatFileSize(chosen.size)} · ` : ""}Uploading… you can
            keep going.
          </span>
          <button
            type="button"
            onClick={() => xhr.current?.abort()}
            className="text-[13.5px] font-semibold underline underline-offset-2"
          >
            Cancel
          </button>
        </div>
        {live}
      </div>
    );
  }

  if (hasStoredFile && status !== "error") {
    return (
      <div className="flex max-w-(--st-tile-max) flex-col gap-2">
        <div className="flex items-center gap-3 rounded-(--st-tile-br) border border-(--st-text) bg-(--st-field) px-3.5 py-3">
          {chosen?.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL for the file just picked
            <img
              src={chosen.preview}
              alt=""
              className="size-12 shrink-0 rounded-[8px] border border-(--st-line) object-cover"
            />
          ) : (
            <span className="grid size-12 shrink-0 place-items-center rounded-[8px] bg-(--st-primary) text-(--st-on-primary)">
              <FileCheck aria-hidden className="size-5" />
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-[14.5px]">
              {chosen?.name ??
                (value ? uploadNames?.get(String(value)) : undefined) ??
                "File uploaded"}
            </b>
            <span className="text-[12.5px] text-(--st-muted)">
              {chosen ? (
                <>
                  {chosen.size ? `${formatFileSize(chosen.size)} · ` : ""}
                  <span>Uploaded</span>
                </>
              ) : (
                "Choose another to replace it"
              )}
            </span>
          </span>
          <label className="cursor-pointer text-[13.5px] font-semibold underline underline-offset-2">
            Replace
            {picker(allTypes)}
          </label>
          <button
            type="button"
            aria-label={`Remove ${chosen?.name ?? "file"}`}
            onClick={() => {
              setChosen(null);
              setAnnouncement("File removed");
              onChange(undefined);
            }}
            className="grid size-11 place-items-center rounded-sm"
          >
            <X className="size-[18px]" />
          </button>
        </div>
        {live}
      </div>
    );
  }

  const error = status === "error";
  return (
    <div className="flex max-w-(--st-tile-max) flex-col gap-2">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-(--st-tile-br) border-2 border-dashed px-5 py-8 text-center in-data-[mode=phone]:px-4 in-data-[mode=phone]:py-7",
          error
            ? "border-[#b42318]"
            : dragging
              ? "border-(--st-primary) bg-(--st-sel)"
              : "border-(--st-line) bg-(--st-field)",
        )}
      >
        {error ? (
          <FileX aria-hidden className="size-7 text-[#b42318]" />
        ) : (
          <Upload aria-hidden className="size-7 text-(--st-primary-ink)" />
        )}
        <span className="text-[15px] font-semibold">
          {error ? (
            (refusedName ?? "Not uploaded")
          ) : dragging ? (
            "Drop it here"
          ) : (
            <>
              {/* Phones can't drag: the zone is the "Browse files" button. */}
              <span className="in-data-[mode=phone]:hidden pointer-coarse:hidden">
                Choose a file or drag it here
              </span>
              <span className="hidden in-data-[mode=phone]:inline pointer-coarse:inline">
                Browse files
              </span>
            </>
          )}
        </span>
        <span className="text-[13px] text-(--st-muted)">
          {error ? `Choose another file · ${limits}` : limits}
        </span>
        {picker(allTypes)}
      </label>
      {imagesAllowed && (
        // Phones: the camera, and the photo library, one tap away.
        <div className="hidden gap-2 in-data-[mode=phone]:flex pointer-coarse:flex">
          <label className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-(--st-br) border border-(--st-line) bg-(--st-field) px-3 text-[14.5px] font-semibold">
            <Camera aria-hidden className="size-[18px]" />
            Take a photo
            {picker("image/*", "environment")}
          </label>
          <label className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-(--st-br) border border-(--st-line) bg-(--st-field) px-3 text-[14.5px] font-semibold">
            <Images aria-hidden className="size-[18px]" />
            Choose from photos
            {picker("image/*")}
          </label>
        </div>
      )}
      {error && <StageError>{errorMessage}</StageError>}
      {live}
    </div>
  );
}
