import { getRuntimeDb } from "@/lib/runtime";
import {
  handleOperatorAnnouncementCreate,
  handleOperatorAnnouncementsList,
} from "@/lib/route-handlers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorAnnouncementsList(request, db);
}

export async function POST(request: Request) {
  const db = await getRuntimeDb();
  return handleOperatorAnnouncementCreate(request, db);
}
