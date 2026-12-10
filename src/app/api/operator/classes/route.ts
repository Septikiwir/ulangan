import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorClassCreate,
  handleOperatorClassesList,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorClassesList(request, db);
}

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorClassCreate(request, db);
}
