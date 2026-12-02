"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select } from "@/components/admin/Select";
import { monthName } from "@/lib/finance-shared";

// ‹ Month › selector of the finance pages; picking another period (input type=month) adds it to the list.
export function MonthNav({ month, months, basePath, params = {}, picker = true }: {
  month: string; months: string[]; basePath: string; params?: Record<string, string>; picker?: boolean;
}) {
  const router = useRouter();
  const go = (value: string) => {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    const search = new URLSearchParams({ ...params, m: value });
    router.push(`${basePath}?${search.toString()}`, { scroll: false });
  };
  const index = months.indexOf(month);
  return (
    <div className="month-nav">
      <button type="button" className="icon-square" aria-label="Mois précédent" disabled={index <= 0} onClick={() => go(months[index - 1])}><ChevronLeft size={16} aria-hidden="true" /></button>
      <Select value={month} onChange={(event) => go(event.target.value)} aria-label="Mois affiché">
        {months.map((value) => <option key={value} value={value}>{monthName(value)}</option>)}
      </Select>
      {picker && <input type="month" className="month-input" aria-label="Choisir une autre période" title="Choisir une autre période" value={month} onChange={(event) => go(event.target.value)} />}
      <button type="button" className="icon-square" aria-label="Mois suivant" disabled={index < 0 || index >= months.length - 1} onClick={() => go(months[index + 1])}><ChevronRight size={16} aria-hidden="true" /></button>
    </div>
  );
}
