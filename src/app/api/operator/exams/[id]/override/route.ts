import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorExamOverride, jsonNoStore } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const examId = Number(id);
  if (!Number.isInteger(examId) || examId <= 0) {
    return jsonNoStore({ error: "ID ujian tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorExamOverride(request, examId, db);
}
