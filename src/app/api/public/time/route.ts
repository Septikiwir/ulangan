import { handlePublicTime } from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET() {
  return handlePublicTime();
}
