"use client";

import { useEffect, type RefObject } from "react";

/** Closes a menu when the pointer goes down outside it. */
export function useOutsidePointer(open: boolean, rootRef: RefObject<HTMLElement | null>, onOutside: () => void) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onOutside();
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open, rootRef, onOutside]);
}
