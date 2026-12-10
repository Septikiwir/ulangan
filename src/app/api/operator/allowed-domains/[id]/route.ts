import { getRuntimeDb } from "@/lib/runtime";
import { handleOperatorDomainDelete, jsonNoStore } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const domainId = Number(id);
  if (!Number.isInteger(domainId) || domainId <= 0) {
    return jsonNoStore({ error: "ID domain tidak valid." }, 400);
  }
  const db = await getRuntimeDb();
  return handleOperatorDomainDelete(request, domainId, db);
}
