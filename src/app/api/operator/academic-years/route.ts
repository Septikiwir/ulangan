import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorAcademicYearCreate } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorAcademicYearCreate(request, db);
}
