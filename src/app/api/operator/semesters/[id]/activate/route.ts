import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorSemesterActivate, jsonNoStore } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const semesterId = Number(id);
  if (!Number.isInteger(semesterId) || semesterId <= 0) {
    return jsonNoStore({ error: "ID semester tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorSemesterActivate(request, semesterId, db);
}
