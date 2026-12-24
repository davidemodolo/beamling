"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { LLM_PROVIDERS, modelInfo, modelProvider, suggestedModels } from "@/lib/provider-catalog";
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
  value: string;
  groups: PickerGroup[];
  onChange: (value: string) => void;
  /** Only the icon and chevron, for tight rows such as the answer footer. */
  compact?: boolean;
}

/**
 * The suggested models of every provider with a saved key, plus the selected one. Without any key,
 * every provider is listed and marked.
 */
export function modelPickerGroups(keyed: ReadonlySet<string>, selected: string): PickerGroup[] {
  const usable = LLM_PROVIDERS.filter((provider) => keyed.has(provider.id));
  return (usable.length ? usable : LLM_PROVIDERS).map((provider) => {
    const models = suggestedModels(provider.id);
    const current = modelProvider(selected) === provider.id ? modelInfo(selected) : undefined;
    if (current && !models.some((model) => model.id === current.id)) models.unshift(current);
    return {
      label: provider.name,
      options: models.map((model) => ({
        value: model.id,
        label: model.name,
        note: keyed.has(provider.id) ? undefined : "no key",
      })),
    };
  });
}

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

/** A pill that opens a listbox above the composer: native selects cannot be styled. */
export function ComposerPicker({ label, title, icon, value, groups, onChange, compact }: ComposerPickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const options = groups.flatMap((group) => group.options);
  const text = options.find((option) => option.value === value)?.label ?? value;

  useOutsidePointer(open, rootRef, () => setOpen(false));
  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-value="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setActive(value || (options[0]?.value ?? ""));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  const choose = (next: string) => {
    if (next !== value) onChange(next);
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
    else if (event.key === "Escape" || event.key === "Tab") close();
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
          ref={listRef}
          id={`${id}-list`}
          className="composer-picker-menu composer-picker-list"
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
                  aria-selected={option.value === value}
                  className={`composer-picker-option${option.value === active ? " is-active" : ""}`}
                  onPointerEnter={() => setActive(option.value)}
                  onClick={() => choose(option.value)}
                >
                  <span>{option.label}</span>
                  {option.note ? <span className="composer-picker-note">{option.note}</span> : null}
                  {option.value === value ? <Icon name="check" size={13} /> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
