import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRuntimeDb } from "@/lib/runtime";
import { getSessionByToken, isOperatorRole, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function requireOperatorPageSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const db = await getRuntimeDb();
  const session = await getSessionByToken(db, token);
  if (!session || !isOperatorRole(session.user.role)) {
    redirect("/operator/login");
  }
  return { db, session };
}
