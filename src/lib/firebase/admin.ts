import "server-only";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const cleanEnv = (value?: string) =>
  value?.trim().replace(/,\s*$/, "").replace(/^["']|["']$/g, "").trim();

const isNew = getApps().length === 0;
const projectId =
  cleanEnv(process.env.FIREBASE_PROJECT_ID) ||
  cleanEnv(process.env.FIREBASE_ADMIN_PROJECT_ID) ||
  cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
const clientEmail =
  cleanEnv(process.env.FIREBASE_CLIENT_EMAIL) ||
  cleanEnv(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
const privateKey = (
  cleanEnv(process.env.FIREBASE_PRIVATE_KEY) ||
  cleanEnv(process.env.FIREBASE_ADMIN_PRIVATE_KEY)
)?.replace(/\\n/g, "\n");

function initializeFirebaseAdmin() {
  if (clientEmail || privateKey) {
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        "Firebase Admin service-account credentials are incomplete. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY together.",
      );
    }

    return initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
}

const app = isNew ? initializeFirebaseAdmin() : getApp();

export const adminAuth = getAuth(app);
export const adminDb = getFirestore(app);
if (isNew) {
  // settings() may only be called once, so it's guarded against hot reload
  adminDb.settings({ ignoreUndefinedProperties: true, preferRest: true });
}