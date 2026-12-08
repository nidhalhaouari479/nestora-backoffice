"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import type { Faculty } from "@/lib/catalog-shared";
import { reorderFacultiesAction } from "./actions";

type Row = Faculty & { listing_universities: { count: number }[] };

// Faculties in display order. With `reorderable`, rows are moved by dragging the handle or with the arrows;
// the new order is saved at once (1, 2, 3…), and it is the order of the student app.
export function FacultiesTable({ faculties, canManage, reorderable }: { faculties: Row[]; canManage: boolean; reorderable: boolean }) {
  const [rows, setRows] = useState(faculties);
  const [source, setSource] = useState(faculties);
  const [dragId, setDragId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dragStart = useRef<string[]>([]);

  // Fresh data from the server (after a save or a filter) replaces the local order.
  if (source !== faculties) {
    setSource(faculties);
    setRows(faculties);
  }

  function save(next: Row[], previous: Row[]) {
    const ids = next.map((row) => row.id);
    if (ids.join() === previous.map((row) => row.id).join()) return;
    setRows(next);
    startTransition(async () => {
      const result = await reorderFacultiesAction(ids);
      if (result.error) {
        setRows(previous);
        notify.error(result.error);
      } else {
        notify.success("Ordre d’affichage enregistré.");
      }
    });
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row);
    save(next, rows);
  }

  function dragOver(overId: string) {
    if (!dragId || dragId === overId) return;
    setRows((current) => {
      const from = current.findIndex((row) => row.id === dragId);
      const to = current.findIndex((row) => row.id === overId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [row] = next.splice(from, 1);
      next.splice(to, 0, row);
      return next;
    });
  }

  function dragEnd() {
    const before = dragStart.current;
    setDragId(null);
    setArmedId(null);
    const previous = before.map((id) => rows.find((row) => row.id === id)).filter((row): row is Row => Boolean(row));
    save(rows, previous);
  }

  return (
    <table className={`data-table faculties-table${pending ? " is-saving" : ""}`}>
      <thead>
        <tr><th className="order-col">Ordre</th><th>Faculté</th><th>Ville</th><th>Maisons</th><th>Partenariat</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr>
      </thead>
      <tbody>
        {rows.map((faculty, index) => (
          <tr key={faculty.id} className={dragId === faculty.id ? "is-dragging" : undefined}
            draggable={reorderable && armedId === faculty.id}
            onDragStart={(event) => {
              dragStart.current = rows.map((row) => row.id);
              setDragId(faculty.id);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", faculty.id);
            }}
            onDragOver={(event) => { if (dragId) { event.preventDefault(); dragOver(faculty.id); } }}
            onDrop={(event) => event.preventDefault()}
            onDragEnd={dragEnd}>
            <td className="order-col">
              <span className="order-cell">
                {reorderable && (
                  <span className="drag-handle" title="Glisser pour déplacer" aria-hidden="true"
                    onPointerDown={() => setArmedId(faculty.id)} onPointerUp={() => setArmedId(null)}>
                    <GripVertical size={16} />
                  </span>
                )}
                <span className="order-num">{index + 1}</span>
                {reorderable && (
                  <span className="order-buttons">
                    <button type="button" disabled={index === 0 || pending} onClick={() => move(index, -1)} aria-label={`Monter ${faculty.short_name ?? faculty.name}`}><ArrowUp size={14} /></button>
                    <button type="button" disabled={index === rows.length - 1 || pending} onClick={() => move(index, 1)} aria-label={`Descendre ${faculty.short_name ?? faculty.name}`}><ArrowDown size={14} /></button>
                  </span>
                )}
              </span>
            </td>
            <td>
              <span className="cell-with-thumb">
                <span className="thumb" style={faculty.image_url ? { backgroundImage: `url('${faculty.image_url}')`, backgroundPosition: faculty.image_position } : undefined} aria-hidden="true" />
                <span><strong>{faculty.short_name ?? faculty.name}</strong><small>{faculty.name}</small></span>
              </span>
            </td>
            <td>{faculty.city}</td>
            <td><Link href={`/properties?faculty=${faculty.id}`} className="table-link">{faculty.listing_universities[0]?.count ?? 0}</Link></td>
            <td>{faculty.is_partner
              ? <><span className="pill pill-warning partner-pill">★ Partenaire</span><small>−{Number(faculty.partner_discount_pct)} % · {faculty.partner_discount_months} mois</small></>
              : <span className="muted">—</span>}</td>
            <td><span className={`pill ${faculty.is_active ? "pill-success" : "pill-neutral"}`}>{faculty.is_active ? "Visible" : "Masquée"}</span></td>
            <td className="table-actions">{canManage && <Link href={`/universities/${faculty.id}`} className="table-link">Modifier</Link>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
