import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorLogin } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorLogin(request, db);
}
