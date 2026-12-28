import { useEffect, useRef, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";

const HOLD_MS = 400;

/** Holding Space in a text field talks until the key is released; a short press types a space. */
export function useHoldToTalk({ enabled, onChange, start, release }: { enabled: boolean; onChange: (value: string) => void; start: () => void; release: () => void }) {
  const hold = useRef<{ timer: number; talking: boolean } | null>(null);
  const end = () => {
    if (!hold.current) return;
    clearTimeout(hold.current.timer);
    if (hold.current.talking) release();
    hold.current = null;
  };
  useEffect(() => () => clearTimeout(hold.current?.timer), []);

  return {
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key !== " ") {
        // Fast typing presses the next letter before Space is up.
        if (hold.current && !hold.current.talking) end();
        return;
      }
      if (hold.current) return event.preventDefault();
      if (!enabled || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
      // On touch keyboards a long press on Space moves the cursor.
      if (window.matchMedia("(pointer: coarse)").matches) return;
      const field = event.currentTarget;
      const { value, selectionStart, selectionEnd } = field;
      const timer = window.setTimeout(() => {
        hold.current = { timer, talking: true };
        // Takes back the space typed by the press.
        flushSync(() => onChange(value));
        field.setSelectionRange(selectionStart, selectionEnd);
        start();
      }, HOLD_MS);
      hold.current = { timer, talking: false };
    },
    onKeyUp: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === " ") end();
    },
    onBlur: end,
  };
}
