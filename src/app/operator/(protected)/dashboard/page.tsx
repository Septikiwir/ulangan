import { getRuntimeDb } from "@/lib/runtime";
import { getOperatorDashboardMetrics } from "@/services/operator";
import { DashboardClient } from "@/components/operator/DashboardClient";

export const dynamic = "force-dynamic";

export default async function OperatorDashboardPage() {
  const db = await getRuntimeDb();
  const initialData = await getOperatorDashboardMetrics(db);
  return <DashboardClient initialData={initialData} />;
}
