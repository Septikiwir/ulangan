import { getRuntimeDb } from "@/lib/runtime";
import { handlePublicExamDetail } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ publicId: string }> }
) {
  const { publicId } = await context.params;
  const db = await getRuntimeDb();
  return handlePublicExamDetail(request, publicId, db);
}
