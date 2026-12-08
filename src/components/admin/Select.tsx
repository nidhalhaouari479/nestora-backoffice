"use client";

import { Children, isValidElement, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

// Drop-in replacement for <select> with the AlmaDwell look (the native dropdown list depends on the OS).
// Same usage: <Select name value|defaultValue onChange><option value="…">…</option></Select>.
// The value is sent with the form through a hidden input; onChange receives { target: { value } }.

type Option = { value: string; label: string; disabled: boolean };
type ChangeEvent = { target: { value: string; name?: string } };

type Props = {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (event: ChangeEvent) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
  // Submits the surrounding form as soon as a value is chosen (filters).
  autoSubmit?: boolean;
  // Adds a search field at the top of the list (long lists: clients, houses…).
  searchable?: boolean;
  searchPlaceholder?: string;
  children?: ReactNode;
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function readOptions(children: ReactNode): Option[] {
  const options: Option[] = [];
  Children.toArray(children).forEach((child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(child)) return;
    if (child.type === "option") {
      const label = textOf(child.props.children);
      options.push({ value: child.props.value === undefined ? label : String(child.props.value), label, disabled: Boolean(child.props.disabled) });
    } else if (child.props.children) {
      options.push(...readOptions(child.props.children)); // <optgroup> or fragments
    }
  });
  return options;
}

export function Select({ id, name, value, defaultValue, onChange, disabled, required, className, autoSubmit, searchable, searchPlaceholder = "Rechercher…", children, ...rest }: Props) {
  const allOptions = readOptions(children);
  const [query, setQuery] = useState("");
  const term = searchable ? normalize(query.trim()) : "";
  // While searching, only matching options are listed (and navigated with the keyboard).
  const options = term ? allOptions.filter((option) => option.value !== "" && normalize(option.label).includes(term)) : allOptions;
  const firstEnabled = allOptions.find((option) => !option.disabled)?.value ?? "";
  const [inner, setInner] = useState(defaultValue ?? firstEnabled);
  const current = value ?? inner;
  const selected = allOptions.find((option) => option.value === current) ?? (value === undefined && defaultValue === undefined ? allOptions[0] : undefined);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  function choose(option: Option) {
    if (option.disabled) return;
    if (value === undefined) setInner(option.value);
    onChange?.({ target: { value: option.value, name } });
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
    if (autoSubmit) {
      const form = triggerRef.current?.closest("form");
      // Wait for the hidden input to hold the new value.
      if (form) requestAnimationFrame(() => form.requestSubmit());
    }
  }

  // Opens below the field, or above when there is not enough room; fixed so tables never clip it.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < 220 && above > below;
    setPlace({
      left: rect.left, width: Math.max(rect.width, 180),
      ...(up ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      maxHeight: Math.min(searchable ? 360 : 300, up ? above : below),
    });
  }, [open, searchable]);

  useEffect(() => {
    if (open && searchable && place) searchRef.current?.focus();
  }, [open, searchable, place]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
    const close = (event: Event) => {
      const target = event.target as Node;
      if (popRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    const onScroll = (event: Event) => { if (!popRef.current?.contains(event.target as Node)) { setOpen(false); setQuery(""); } };
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  function openList() {
    if (disabled) return;
    setActive(Math.max(options.findIndex((option) => option.value === current), 0));
    setOpen(true);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;
    const move = (step: number) => {
      let index = active;
      for (let i = 0; i < options.length; i++) {
        index = (index + step + options.length) % options.length;
        if (!options[index].disabled) break;
      }
      setActive(index);
      listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
    };
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openList();
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open && options[active]) choose(options[active]);
      else openList();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setQuery("");
      triggerRef.current?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
      setQuery("");
    } else if (searchable && !open && event.key.length === 1 && /\S/.test(event.key)) {
      // Typing on the closed field starts a search.
      event.preventDefault();
      setQuery(event.key);
      openList();
    } else if (!searchable && event.key.length === 1 && /\S/.test(event.key)) {
      // Type-ahead: jump to the first option starting with the letter.
      const letter = event.key.toLowerCase();
      const index = options.findIndex((option, i) => i > (open ? active : -1) && !option.disabled && option.label.toLowerCase().startsWith(letter));
      const found = index >= 0 ? index : options.findIndex((option) => !option.disabled && option.label.toLowerCase().startsWith(letter));
      if (found >= 0) {
        if (open) { setActive(found); listRef.current?.children[found]?.scrollIntoView({ block: "nearest" }); }
        else choose(options[found]);
      }
    }
  }

  return (
    <span className={`nice-select ${className ?? ""} ${disabled ? "is-disabled" : ""}`}>
      {name && !disabled && <input type="hidden" name={name} value={current} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`nice-select-trigger ${open ? "is-open" : ""} ${selected && selected.value !== "" ? "" : "is-placeholder"}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-required={required || undefined}
        aria-label={rest["aria-label"]}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span className="nice-select-value">{selected?.label ?? "—"}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && place && createPortal(
        <div ref={popRef} className={`nice-select-pop${searchable ? " is-searchable" : ""}`}
          style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}>
        {searchable && (
          <label className="nice-select-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">{searchPlaceholder}</span>
            <input ref={searchRef} value={query} placeholder={searchPlaceholder} autoComplete="off"
              role="searchbox" aria-controls={listId}
              onChange={(event) => { setQuery(event.target.value); setActive(0); }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === "Escape" || event.key === "Tab") onKeyDown(event);
              }} />
          </label>
        )}
        <ul ref={listRef} id={listId} role="listbox" className="nice-select-list">
          {options.length === 0 && <li className="nice-select-empty" role="presentation">Aucun résultat</li>}
          {options.map((option, index) => (
            <li key={`${option.value}-${index}`} role="option" aria-selected={option.value === current} aria-disabled={option.disabled || undefined}
              className={`${index === active ? "is-active" : ""} ${option.disabled ? "is-disabled" : ""}`}
              onMouseEnter={() => setActive(index)} onMouseDown={(event) => { event.preventDefault(); choose(option); }}>
              <span>{option.label}</span>
              {option.value === current && <Check size={15} aria-hidden="true" />}
            </li>
          ))}
        </ul>
        </div>,
        document.body,
      )}
    </span>
  );
}
