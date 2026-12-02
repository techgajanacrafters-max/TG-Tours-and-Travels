import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase/admin-auth";
import { SESSION_COOKIE, SESSION_MAX_AGE_MS } from "@/lib/auth/session";
import { isModuleKey, ROLES } from "@/types/roles";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const idToken = body?.idToken as string | undefined;
  if (!idToken) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);

    const role = decoded.role;
    if (typeof role !== "string" || !ROLES.includes(role as typeof ROLES[number])) {
      return NextResponse.json({ error: "No role assigned" }, { status: 403 });
    }
    if (
      role === "employee"
      && (!Array.isArray(decoded.modules) || !decoded.modules.some(isModuleKey))
    ) {
      return NextResponse.json({ error: "No modules assigned" }, { status: 403 });
    }

    // Only accept a fresh sign-in (within 5 minutes)
    if (Date.now() / 1000 - decoded.auth_time > 5 * 60) {
      return NextResponse.json({ error: "Stale sign-in" }, { status: 401 });
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_MAX_AGE_MS,
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    return res;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    const message = err instanceof Error ? err.message : "";
    if (
      message.includes("Firebase Admin configuration") ||
      message.includes("Firebase project mismatch") ||
      code === "auth/internal-error"
    ) {
      return NextResponse.json(
        { error: message || "Authentication service error" },
        { status: 500 },
      );
    }
    if (code === "auth/user-disabled") {
      return NextResponse.json({ error: "Account is disabled" }, { status: 403 });
    }
    return NextResponse.json(
      { error: message || "Unauthorized", ...(code ? { code } : {}) },
      { status: 401 },
    );
  }
}
