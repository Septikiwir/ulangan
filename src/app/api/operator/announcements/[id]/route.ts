import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorAnnouncementDelete,
  handleOperatorAnnouncementUpdate,
  jsonNoStore,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const annId = Number(id);
  if (!Number.isInteger(annId) || annId <= 0) {
    return jsonNoStore({ error: "ID pengumuman tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorAnnouncementUpdate(request, annId, db);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const annId = Number(id);
  if (!Number.isInteger(annId) || annId <= 0) {
    return jsonNoStore({ error: "ID pengumuman tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorAnnouncementDelete(request, annId, db);
}
