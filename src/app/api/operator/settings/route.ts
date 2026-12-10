import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorSettingsGet,
  handleOperatorSettingsUpdate,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorSettingsGet(request, db);
}

export async function PATCH(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorSettingsUpdate(request, db);
}
