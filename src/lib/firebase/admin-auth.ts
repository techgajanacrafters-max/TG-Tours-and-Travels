import "server-only";
import type { Auth } from "firebase-admin/auth";
import { restAdminAuth } from "./auth-rest";

export const adminAuth = restAdminAuth as unknown as Auth;
