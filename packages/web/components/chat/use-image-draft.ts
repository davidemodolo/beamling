"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { isPdfName, MAX_FILE_NAME_CHARS, MAX_FILE_PROMPT_CHARS, MAX_FILES_PER_QUESTION, MAX_IMAGES_PER_QUESTION } from "@/lib/attachments";
import { FileError, isReadable, prepareImage, readFile, type PreparedFile, type PreparedImage } from "@/lib/images";

/** A picked file. With an error it is shown, but the question cannot be sent until it is removed. */
export interface DraftFile extends PreparedFile {
  error?: string;
}

const reason = (cause: unknown, fallback: string) => (cause instanceof FileError ? cause.message : fallback);

async function draftFile(file: File): Promise<DraftFile> {
  const draft = { id: crypto.randomUUID(), name: file.name.slice(-MAX_FILE_NAME_CHARS) };
  try {
    return { ...draft, text: await readFile(file) };
  } catch (cause) {
    return { ...draft, text: "", error: reason(cause, "This file could not be read.") };
  }
}

/** Marks the PDFs that do not fit in the text a question reads, after the files before them. */
function checkRoom(files: DraftFile[]): DraftFile[] {
  let used = 0;
  return files.map((file) => {
    if (file.error) return file;
    if (isPdfName(file.name) && used + file.text.length > MAX_FILE_PROMPT_CHARS) {
      return {
        ...file,
        error: `This PDF does not fit with the other files. A question reads up to ${MAX_FILE_PROMPT_CHARS.toLocaleString("en-US")} characters of files.`,
      };
    }
    used += file.text.length;
    return file;
  });
}

/**
 * The images and files picked for the next question: added from a file picker, paste or drop, and
 * prepared on the device (images are resized, text files are read, PDFs become Markdown).
 */
export function useImageDraft(onError: (message: string) => void) {
  const [images, setImages] = useState<PreparedImage[]>([]);
  const [picked, setPicked] = useState<DraftFile[]>([]);
  const [adding, setAdding] = useState(0);
  // Picked and being prepared, counted at once so quick successive adds see each other.
  const taken = useRef({ images: 0, files: 0 });
  const files = useMemo(() => checkRoom(picked), [picked]);

  const add = useCallback(
    async (chosen: File[]) => {
      const pickedImages = chosen.filter((file) => file.type.startsWith("image/"));
      const pickedFiles = chosen.filter((file) => !file.type.startsWith("image/") && isReadable(file));
      if (chosen.length > pickedImages.length + pickedFiles.length) onError("Only images, PDFs and .md or .txt files can be attached.");
      const imageRoom = MAX_IMAGES_PER_QUESTION - taken.current.images;
      const fileRoom = MAX_FILES_PER_QUESTION - taken.current.files;
      if (pickedImages.length > imageRoom) onError(`Attach at most ${MAX_IMAGES_PER_QUESTION} images per question.`);
      if (pickedFiles.length > fileRoom) onError(`Attach at most ${MAX_FILES_PER_QUESTION} files per question.`);
      const acceptedImages = pickedImages.slice(0, Math.max(0, imageRoom));
      const acceptedFiles = pickedFiles.slice(0, Math.max(0, fileRoom));
      const count = acceptedImages.length + acceptedFiles.length;
      if (!count) return;
      taken.current.images += acceptedImages.length;
      taken.current.files += acceptedFiles.length;
      setAdding((current) => current + count);
      const [imageResults, readFiles] = await Promise.all([
        Promise.allSettled(acceptedImages.map(prepareImage)),
        Promise.all(acceptedFiles.map(draftFile)),
      ]);
      setAdding((current) => current - count);
      const readyImages = imageResults.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
      taken.current.images -= acceptedImages.length - readyImages.length;
      const failed = imageResults.find((result) => result.status === "rejected");
      if (failed) onError(reason(failed.reason, "This image could not be attached."));
      if (readyImages.length) setImages((current) => [...current, ...readyImages]);
      if (readFiles.length) setPicked((current) => [...current, ...readFiles]);
    },
    [onError],
  );

  // Only shown attachments can be removed, so each removal frees one place.
  const remove = useCallback((id: string) => {
    setImages((current) => {
      const next = current.filter((image) => image.id !== id);
      taken.current.images = Math.max(0, taken.current.images - (current.length - next.length));
      return next;
    });
    setPicked((current) => {
      const next = current.filter((file) => file.id !== id);
      taken.current.files = Math.max(0, taken.current.files - (current.length - next.length));
      return next;
    });
  }, []);
  const clear = useCallback(() => {
    taken.current = { images: 0, files: 0 };
    setImages([]);
    setPicked([]);
  }, []);

  return { images, files, adding: adding > 0, add, remove, clear };
}
