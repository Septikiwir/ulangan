import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorExamCreate,
  handleOperatorExamsList,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorExamsList(request, db);
}

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorExamCreate(request, db);
}
