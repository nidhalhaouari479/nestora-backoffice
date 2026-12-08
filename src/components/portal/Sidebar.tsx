"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { BrandLogo, Wordmark } from "@/components/BrandLogo";
import { NavIcon } from "./NavIcon";
import { isActive, type NavGroup } from "./nav";

export type SidebarProps = {
  groups: NavGroup[];
  user: { name: string; roleLabel: string };
  brandSubtitle: string;
  logoutHref: string;
  collapsed: boolean;
  variant: "desktop" | "drawer";
  onOpenSearch?: () => void;
  onToggleCollapse?: () => void;
  onClose?: () => void;
};

export function initials(name: string) {
  return name.split(" ").filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

export function Sidebar({ groups, user, brandSubtitle, logoutHref, collapsed, variant, onOpenSearch, onToggleCollapse, onClose }: SidebarProps) {
  const pathname = usePathname();
  // "New since last visit" badges (clearOnVisit): hidden once the section is opened, until the count changes.
  // The server also forgets them (cookie set by proxy.ts); this hides them at once during client navigation.
  const [seen, setSeen] = useState<Record<string, number>>({});
  const opened = groups.flatMap((group) => group.items)
    .filter((item) => item.clearOnVisit && item.badge && isActive(item, pathname) && seen[item.href] !== item.badge);
  if (opened.length) setSeen((current) => ({ ...current, ...Object.fromEntries(opened.map((item) => [item.href, item.badge as number])) }));

  return (
    <aside className={`sidebar sidebar-${variant}`} data-collapsed={collapsed ? "true" : undefined}>
      <div className="sidebar-brand">
        <BrandLogo size={34} onLight />
        <div className="sidebar-brand-text">
          <strong><Wordmark /></strong>
          <small>{brandSubtitle}</small>
        </div>
        {variant === "drawer" && (
          <button type="button" className="ghost-icon sidebar-close" aria-label="Fermer le menu" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        )}
      </div>

      {onOpenSearch && (
        <button type="button" className="sidebar-search" onClick={onOpenSearch} title={collapsed ? "Rechercher (Ctrl K)" : undefined}>
          <Search size={16} aria-hidden="true" />
          <span className="sidebar-label">Rechercher…</span>
          <kbd className="sidebar-label">Ctrl K</kbd>
          {collapsed && <span className="sr-only">Rechercher</span>}
        </button>
      )}

      <nav className="sidebar-nav" aria-label="Navigation">
        {groups.map((group) => (
          <div key={group.label} className="nav-group">
            <p className="nav-group-label">{group.label}</p>
            <ul>
              {group.items.map((item) => {
                const active = isActive(item, pathname);
                return (
                  <li key={item.href}>
                    <Link href={item.href} className="nav-item" aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined}>
                      <NavIcon name={item.icon} size={18} strokeWidth={active ? 2.2 : 1.8} />
                      <span className="sidebar-label">{item.label}</span>
                      {item.badge && !(item.clearOnVisit && seen[item.href] === item.badge) ? (
                        <span className="nav-badge" title={item.badgeLabel ? `${item.badge} ${item.badgeLabel}` : undefined}>
                          <span aria-hidden="true">{item.badge > 99 ? "99+" : item.badge}</span>
                          <span className="sr-only">{item.badge} {item.badgeLabel ?? "à traiter"}</span>
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <span className="sidebar-avatar" aria-hidden="true">{initials(user.name)}</span>
          <div className="sidebar-label">
            <strong>{user.name}</strong>
            <small>{user.roleLabel}</small>
          </div>
          <form action={logoutHref} method="post" className="sidebar-label">
            <button type="submit" className="ghost-icon" aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} aria-hidden="true" /></button>
          </form>
        </div>
        {variant === "desktop" && (
          <button type="button" className="sidebar-collapse" onClick={onToggleCollapse} aria-expanded={!collapsed} title={collapsed ? "Déplier le menu" : undefined}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            <span className="sidebar-label">Réduire le menu</span>
            {collapsed && <span className="sr-only">Déplier le menu</span>}
          </button>
        )}
      </div>
    </aside>
  );
}
