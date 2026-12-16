"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

// href → link ; onSelect → button (opens a dialog, runs an action…). danger: red entry.
export type RowMenuItem = { label: ReactNode; icon?: ReactNode; danger?: boolean } & ({ href: string; onSelect?: never } | { href?: never; onSelect: () => void });

// Table row actions: a main button + a chevron that opens a menu of links. The menu is rendered in a
// portal so the table's horizontal scroll container cannot clip it.
export function RowMenu({ primary, items, label = "Plus d’actions" }: { primary?: ReactNode; items: RowMenuItem[]; label?: string }) {
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = position !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !toggle.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function onToggle() {
    if (open) return setPosition(null);
    const rect = toggle.current?.getBoundingClientRect();
    if (rect) setPosition({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
  }

  return (
    <div className="row-actions">
      {primary}
      <button ref={toggle} type="button" className="button-outline button-small row-actions-toggle" aria-haspopup="menu" aria-expanded={open}
        aria-label={label} title={label} onClick={onToggle}>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {position && createPortal(
        <div ref={menu} className="row-actions-menu" role="menu" style={{ top: position.top, right: position.right }}>
          {items.map((item, index) => {
            const className = item.danger ? "is-danger" : undefined;
            // Action entry (onSelect) → button; otherwise a link. Entries without either are skipped.
            if (typeof item.onSelect === "function") {
              const onSelect = item.onSelect;
              return <button key={`action-${index}`} type="button" role="menuitem" className={className} onClick={() => { setPosition(null); onSelect(); }}>{item.icon}{item.label}</button>;
            }
            if (!item.href) return null;
            return <Link key={`link-${index}`} href={item.href} role="menuitem" className={className} onClick={() => setPosition(null)}>{item.icon}{item.label}</Link>;
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}
