import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { adminAuth } from "./admin-auth";
import { restAdminDb } from "./firestore-rest";

export { adminAuth };
export const adminDb = restAdminDb as unknown as Firestore;
