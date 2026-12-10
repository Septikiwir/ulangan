import { redirect } from "next/navigation";
import { getRuntimeDb } from "@/lib/runtime";
import { getBootstrapData } from "@/services/public-portal";
import { findGradeByParam } from "@/lib/scheduling";
import { StudentPortalClient } from "@/components/student/StudentPortalClient";

export const dynamic = "force-dynamic";

export default async function PilihKelasPage({
  params,
}: {
  params: Promise<{ tingkat: string }>;
}) {
  const { tingkat } = await params;
  const db = await getRuntimeDb();
  const bootstrap = await getBootstrapData(db);
  const matchedGrade = findGradeByParam(bootstrap.classes, tingkat);
  if (!matchedGrade) {
    redirect("/pilih-tingkat");
  }
  return (
    <StudentPortalClient
      initialBootstrap={bootstrap}
      initialStep="pick-class"
      initialGrade={matchedGrade}
    />
  );
}
