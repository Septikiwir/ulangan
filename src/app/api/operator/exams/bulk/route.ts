import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorExamsBulk } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorExamsBulk(request, db);
}
