"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { canDownloadReports } from "@/types/roles";

export async function assertReportDownloadAllowed(): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Authentication required." };
  }
  if (!canDownloadReports(user)) {
    return { ok: false, error: "Only Full-Access users (Admin / Manager) can download reports." };
  }
  return { ok: true };
}
