"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MODEL_GROUPS } from "@/lib/provider-catalog";
import { Icon, type IconName } from "./ui/icon";

export interface PickerOption {
  value: string;
  label: string;
  /** Shown after the label, muted, for example "no key". */
  note?: string;
}

export interface PickerGroup {
  label?: string;
  options: PickerOption[];
}

interface ComposerPickerProps {
  label: string;
  title: string;
  icon: IconName;
  /** The selected option, or one per group when each group is its own choice. */
  value: string | string[];
  /** The pill's text when it is not the selected option's label. */
  display?: string;
  groups: PickerGroup[];
  onChange: (value: string) => void;
  /** Shown below the options, outside the listbox: for example a text field. It can close the menu with `usePickerClose`. */
  footer?: ReactNode;
  /** Only the icon and chevron, for tight rows such as the answer footer. */
  compact?: boolean;
}

/** Every model by provider, noting the providers without a saved key. */
export function modelPickerGroups(keyed: ReadonlySet<string>): PickerGroup[] {
  return MODEL_GROUPS.map((group) => ({
    label: group.provider.name,
    options: group.models.map((option) => ({
      value: option.id,
      label: option.name,
      note: keyed.has(option.provider) ? undefined : "no key",
    })),
  }));
}

const PickerClose = createContext<() => void>(() => {});

/** Closes the menu a footer is in, returning focus to its pill. */
export const usePickerClose = () => useContext(PickerClose);

/** A pill that opens a listbox above the composer: native selects cannot be styled. */
export function ComposerPicker({ label, title, icon, value, display, groups, onChange, footer, compact }: ComposerPickerProps) {
  const id = useId();
  const values = Array.isArray(value) ? value : [value];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(values[0] ?? "");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const options = groups.flatMap((group) => group.options);
  const selected = options.find((option) => option.value === values[0]);
  const text = display ?? selected?.label ?? values[0] ?? "";

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    listRef.current?.focus();
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-value="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setActive(values[0] ?? options[0]?.value ?? "");
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  const choose = (next: string) => {
    if (!values.includes(next)) onChange(next);
    close();
  };

  const onListKey = (event: KeyboardEvent) => {
    const index = options.findIndex((option) => option.value === active);
    const move = (to: number) => setActive(options[(to + options.length) % options.length].value);
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(options.length - 1);
    else if (event.key === "Enter" || event.key === " ") choose(active);
    else if (event.key === "Escape" || (event.key === "Tab" && !footer)) close();
    else if (event.key === "Tab") return;
    else return;
    event.preventDefault();
  };

  return (
    <div className="composer-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`composer-picker-button${compact ? " is-compact" : ""}`}
        title={title}
        aria-label={compact ? label : `${label}: ${text}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
      >
        <Icon name={icon} size={14} />
        {compact ? null : <span className="composer-picker-value">{text}</span>}
        <Icon name="chevron-down" size={12} />
      </button>
      {open ? (
        <div
          className="composer-picker-menu"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        >
        <div
          ref={listRef}
          id={`${id}-list`}
          className="composer-picker-list"
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onListKey}
        >
          {groups.map((group, groupIndex) => (
            <div key={group.label ?? groupIndex} role="group" aria-label={group.label}>
              {group.label ? <div className="composer-picker-group">{group.label}</div> : null}
              {group.options.map((option) => (
                <div
                  key={option.value}
                  id={`${id}-${option.value}`}
                  data-value={option.value}
                  role="option"
                  aria-selected={values.includes(option.value)}
                  className={`composer-picker-option${option.value === active ? " is-active" : ""}`}
                  onPointerEnter={() => setActive(option.value)}
                  onClick={() => choose(option.value)}
                >
                  <span>{option.label}</span>
                  {option.note ? <span className="composer-picker-note">{option.note}</span> : null}
                  {values.includes(option.value) ? <Icon name="check" size={13} /> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
        {footer ? (
          <div className="composer-picker-footer">
            <PickerClose.Provider value={close}>{footer}</PickerClose.Provider>
          </div>
        ) : null}
        </div>
      ) : null}
    </div>
  );
}
