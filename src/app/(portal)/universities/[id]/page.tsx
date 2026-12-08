import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { getFaculty, listFaculties } from "@/lib/catalog";
import { FacultyForm } from "../FacultyForm";

export const metadata: Metadata = { title: "Modifier la faculté" };

export default async function EditFacultyPage({ params }: PageProps<"/universities/[id]">) {
  await requirePermission("universities.manage", "universities");
  const { id } = await params;
  const [faculty, all] = await Promise.all([getFaculty(id), listFaculties()]);
  if (!faculty) notFound();
  const order = all.map((item) => ({ id: item.id, label: item.short_name || item.name }));

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Facultés · {faculty.id}</p>
          <h2>{faculty.short_name ?? faculty.name}</h2>
          <p>{faculty.name}</p>
        </div>
      </div>
      <FacultyForm faculty={faculty} order={order} />
    </div>
  );
}
