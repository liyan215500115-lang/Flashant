"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface FilterOption {
  value: string;
  label: string;
}

function selectedIndex(options: FilterOption[], value: string) {
  const index = options.findIndex((option) => option.value === value);
  return index >= 0 ? index : 0;
}

function wrap(index: number, delta: number, count: number) {
  return (index + delta + count) % count;
}

function Caret() {
  return (
    <svg className="pl-caret" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Tick() {
  return (
    <svg className="pl-tick" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12l4 4 10-10" />
    </svg>
  );
}

/**
 * Custom listbox. The menu is positioned against this trigger (not portaled)
 * so it stays left-aligned and the same width as the button.
 */
export function FilterCombo({
  name,
  value,
  options,
  open,
  onOpenChange,
  onChange,
}: {
  name: string;
  value: string;
  options: FilterOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string) => void;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const [activeIndex, setActiveIndex] = useState(() => selectedIndex(options, value));
  const current = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) onOpenChangeRef.current(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function openAt(index: number) {
    setActiveIndex(index);
    onOpenChange(true);
  }

  function choose(index: number) {
    const next = options[index];
    if (next) onChange(next.value);
    onOpenChange(false);
    buttonRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const count = options.length;
    if (count === 0) return;
    if (event.key === "Tab") {
      if (open) onOpenChange(false);
      return;
    }
    if (event.key === "Escape") {
      if (!open) return;
      event.preventDefault();
      onOpenChange(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        openAt(wrap(selectedIndex(options, value), delta, count));
        return;
      }
      setActiveIndex((index) => wrap(index, delta, count));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openAt(selectedIndex(options, value));
        return;
      }
      choose(activeIndex);
    }
  }

  return (
    <div className={open ? "pl-combo is-open" : "pl-combo"} data-testid={`filter-${name}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="pl-combo-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-opt-${activeIndex}` : undefined}
        data-testid={`filter-${name}-trigger`}
        onClick={() => (open ? onOpenChange(false) : openAt(selectedIndex(options, value)))}
        onKeyDown={onKeyDown}
      >
        <span className="pl-value">{current?.label}</span>
        <Caret />
      </button>
      <ul
        id={listId}
        className="pl-menu"
        role="listbox"
        hidden={open ? undefined : true}
        data-testid={`filter-${name}-menu`}
        style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0 }}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <li key={option.value || "all"} role="presentation">
              <button
                type="button"
                id={`${listId}-opt-${index}`}
                role="option"
                tabIndex={-1}
                aria-selected={selected}
                data-active={open && index === activeIndex ? "true" : "false"}
                data-value={option.value}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                <Tick />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
