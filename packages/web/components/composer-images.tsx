"use client";

import { useEffect, useRef } from "react";
import { Icon } from "./ui/icon";
import type { DraftFile } from "./chat/use-image-draft";
import type { PreparedImage } from "@/lib/images";

function Preview({ image, index, onRemove }: { image: PreparedImage; index: number; onRemove: (id: string) => void }) {
  const ref = useRef<HTMLImageElement>(null);
  // The URL lives exactly as long as the preview shows this blob.
  useEffect(() => {
    const url = URL.createObjectURL(image.blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image.blob]);
  return (
    <li className="composer-image">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local blob, not an optimizable asset */}
      <img ref={ref} alt={`Attached image ${index + 1}`} />
      <button type="button" onClick={() => onRemove(image.id)} aria-label={`Remove image ${index + 1}`}>
        <Icon name="x" size={11} />
      </button>
    </li>
  );
}

/** The images and files picked for the next question, each removable. A file that cannot be sent says why. */
export function ComposerImages({
  images,
  files,
  adding,
  onRemove,
}: {
  images: PreparedImage[];
  files: DraftFile[];
  adding: boolean;
  onRemove: (id: string) => void;
}) {
  if (!images.length && !files.length && !adding) return null;
  return (
    <ul className="composer-images" aria-label="Attachments">
      {images.map((image, index) => (
        <Preview key={image.id} image={image} index={index} onRemove={onRemove} />
      ))}
      {files.map((file) => (
        <li key={file.id} className="composer-file-slot">
          {/* Focusable when it failed, so the reason also shows with the keyboard and on touch. */}
          <span
            className={`composer-file${file.error ? " composer-file-failed" : ""}`}
            tabIndex={file.error ? 0 : undefined}
            role={file.error ? "group" : undefined}
            aria-label={file.error ? `${file.name}, cannot be sent` : undefined}
            aria-describedby={file.error ? `why-${file.id}` : undefined}
          >
            <Icon name={file.error ? "alert" : "file"} size={13} />
            <span title={file.error ? undefined : file.name}>{file.name}</span>
            <button type="button" onClick={() => onRemove(file.id)} aria-label={`Remove ${file.name}`}>
              <Icon name="x" size={11} />
            </button>
          </span>
          {file.error ? (
            <span id={`why-${file.id}`} className="composer-file-why" role="alert">
              {file.error}
            </span>
          ) : null}
        </li>
      ))}
      {adding ? (
        <li className="composer-image composer-image-loading" aria-label="Preparing attachment">
          <Icon name="loader" size={14} className="spin" />
        </li>
      ) : null}
    </ul>
  );
}
