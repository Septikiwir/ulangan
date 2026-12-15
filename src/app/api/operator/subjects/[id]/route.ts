import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorSubjectDelete,
  handleOperatorSubjectUpdate,
  jsonNoStore,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const subjectId = Number(id);
  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    return jsonNoStore({ error: "ID mata pelajaran tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorSubjectUpdate(request, subjectId, db);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const subjectId = Number(id);
  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    return jsonNoStore({ error: "ID mata pelajaran tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorSubjectDelete(request, subjectId, db);
}
