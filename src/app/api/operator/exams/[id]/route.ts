import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorExamDelete,
  handleOperatorExamUpdate,
  jsonNoStore,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const examId = Number(id);
  if (!Number.isInteger(examId) || examId <= 0) {
    return jsonNoStore({ error: "ID ujian tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorExamUpdate(request, examId, db);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const examId = Number(id);
  if (!Number.isInteger(examId) || examId <= 0) {
    return jsonNoStore({ error: "ID ujian tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorExamDelete(request, examId, db);
}
