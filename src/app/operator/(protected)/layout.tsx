import React from "react";
import { requireOperatorPageSession } from "@/lib/operator-session";
import { OperatorShell } from "@/components/operator/OperatorShell";

export const dynamic = "force-dynamic";

export default async function ProtectedOperatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = await requireOperatorPageSession();
  return (
    <OperatorShell
      operatorName={session.user.fullName}
      operatorRole={session.user.role}
      initialServerTime={new Date().toISOString()}
    >
      {children}
    </OperatorShell>
  );
}
