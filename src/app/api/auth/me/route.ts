import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorMe } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorMe(request, db);
}
