import { getRuntimeDb } from "@/lib/runtime";
import { getBootstrapData } from "@/services/public-portal";
import { StudentPortalClient } from "@/components/student/StudentPortalClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const db = await getRuntimeDb();
  const bootstrap = await getBootstrapData(db);
  return <StudentPortalClient initialBootstrap={bootstrap} />;
}
