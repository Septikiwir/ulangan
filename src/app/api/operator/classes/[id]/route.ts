import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorClassDelete,
  handleOperatorClassUpdate,
  jsonNoStore,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const classId = Number(id);
  if (!Number.isInteger(classId) || classId <= 0) {
    return jsonNoStore({ error: "ID kelas tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorClassUpdate(request, classId, db);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const classId = Number(id);
  if (!Number.isInteger(classId) || classId <= 0) {
    return jsonNoStore({ error: "ID kelas tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorClassDelete(request, classId, db);
}
