import { getRuntimeDb } from "@/lib/runtime";
import { handlePublicBootstrap } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await getRuntimeDb();
  return handlePublicBootstrap(db);
}
