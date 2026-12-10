import { getRuntimeDb } from "@/lib/runtime";
import { handlePublicExams } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handlePublicExams(request, db);
}
