import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorDomainCreate } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorDomainCreate(request, db);
}
