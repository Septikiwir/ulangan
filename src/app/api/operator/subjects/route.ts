import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorSubjectCreate,
  handleOperatorSubjectsList,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorSubjectsList(request, db);
}

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorSubjectCreate(request, db);
}
