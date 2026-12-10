import { redirect } from "next/navigation";
import { getRuntimeDb } from "@/lib/runtime";
import { getBootstrapData } from "@/services/public-portal";
import { findClassByParam } from "@/lib/scheduling";
import { StudentPortalClient } from "@/components/student/StudentPortalClient";

export const dynamic = "force-dynamic";

export default async function JadwalKelasPage({
  params,
}: {
  params: Promise<{ kelas: string }>;
}) {
  const { kelas } = await params;
  const db = await getRuntimeDb();
  const bootstrap = await getBootstrapData(db);
  const matchedClass = findClassByParam(bootstrap.classes, kelas);
  if (!matchedClass) {
    redirect("/pilih-tingkat");
  }
  return (
    <StudentPortalClient
      initialBootstrap={bootstrap}
      initialStep="schedule"
      initialClassId={matchedClass.id}
    />
  );
}
