"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SelectMenuOption = { value: string; label: string; hint?: string; badge?: ReactNode };

/**
 * A styled single-choice dropdown (a button and a listbox), in place of a native <select>.
 * Keyboard: Enter, Space or the arrows open it; arrows move; Enter or Space picks; Escape or Tab
 * closes. A click outside closes it.
 */
export function SelectMenu({
  label,
  help,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  help?: string;
  value: string;
  options: SelectMenuOption[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    list.current?.focus();
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const show = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
    button.current?.focus();
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setActive((a) => Math.min(options.length - 1, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(options.length - 1);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "Tab") setOpen(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  };

  return (
    <div ref={root} className={cn("relative grid gap-1.5", className)}>
      <span id={`${id}-label`} className="font-semibold text-cream">
        {label}
      </span>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={help ? `${id}-help` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
            e.preventDefault();
            show();
          }
        }}
        className={cn(
          "flex min-h-12 w-full items-center gap-3 rounded-card-sm border bg-ink-raised px-3 py-2 text-left transition-colors",
          open ? "border-ember ring-2 ring-ember/25" : "border-cream-faint hover:border-cream",
        )}
      >
        {selected?.badge}
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate font-semibold text-cream">
          {selected?.label}
        </span>
        <ChevronDown aria-hidden size={18} className={cn("flex-none text-cream-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul
          ref={list}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={`${id}-opt-${active}`}
          onKeyDown={onListKey}
          className="absolute left-0 right-0 top-full z-30 m-0 mt-1.5 grid list-none gap-0.5 rounded-card-sm border border-cream-faint bg-ink-raised p-1.5 shadow-[0_12px_32px_rgb(40_30_20/0.16)] outline-none animate-fade-in"
        >
          {options.map((o, i) => {
            const on = o.value === value;
            return (
              <li
                key={o.value}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={on}
                onPointerMove={() => setActive(i)}
                onClick={() => pick(i)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2",
                  i === active && "bg-ember/10",
                )}
              >
                {o.badge}
                <span className="grid min-w-0 flex-1">
                  <span className={cn("truncate text-cream", on && "font-semibold")}>{o.label}</span>
                  {o.hint && <span className="type-small truncate text-cream-muted">{o.hint}</span>}
                </span>
                {on && <Check aria-hidden size={18} className="flex-none text-ember" />}
              </li>
            );
          })}
        </ul>
      )}
      {help && (
        <p id={`${id}-help`} className="type-small m-0 text-cream-muted">
          {help}
        </p>
      )}
    </div>
  );
}
