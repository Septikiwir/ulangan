import { handleHealth } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleHealth();
}
