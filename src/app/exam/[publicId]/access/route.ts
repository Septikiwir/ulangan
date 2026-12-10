import { getRuntimeDb } from "@/lib/runtime";
import { handleExamAccessRedirect } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ publicId: string }> }
) {
  const { publicId } = await context.params;
  const db = await getRuntimeDb();
  return handleExamAccessRedirect(request, publicId, db);
}
