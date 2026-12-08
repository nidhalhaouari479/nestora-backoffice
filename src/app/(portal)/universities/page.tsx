import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { listFaculties } from "@/lib/catalog";
import { Flash } from "@/components/admin/Flash";
import { FacultiesTable } from "./FacultiesTable";

export const metadata: Metadata = { title: "Facultés" };

export default async function FacultiesPage({ searchParams }: PageProps<"/universities">) {
  const staff = await requireStaff("universities");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const faculties = await listFaculties({ q });
  const canManage = staff.permissions.includes("universities.manage");

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Offre</p>
          <h2>Facultés</h2>
          <p>Les facultés proposées aux étudiants et liées aux maisons.</p>
        </div>
        {canManage && <div className="page-actions"><Link href="/universities/new" className="button-dark"><Plus size={16} aria-hidden="true" />Nouvelle faculté</Link></div>}
      </div>

      <Flash saved={params.saved} />

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder="Nom, nom court ou ville" />
          </label>
          <button type="submit" className="button-outline">Filtrer</button>
          {canManage && <p className="field-hint table-filters-hint">{q ? "Efface la recherche pour changer l’ordre." : "Glisse ⋮⋮ ou utilise les flèches pour changer l’ordre affiché aux étudiants."}</p>}
        </form>

        {faculties.length === 0 ? (
          <p className="panel-empty">Aucune faculté trouvée.</p>
        ) : (
          <div className="table-scroll">
            <FacultiesTable faculties={faculties} canManage={canManage} reorderable={canManage && !q} />
          </div>
        )}
      </section>
    </div>
  );
}
