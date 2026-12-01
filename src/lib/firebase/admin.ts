import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const globalForFirebase = globalThis as typeof globalThis & {
  __adminDbConfigured?: boolean;
};

function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;

  const missing: string[] = [];
  if (!projectId) missing.push("FIREBASE_PROJECT_ID");
  if (!clientEmail) missing.push("FIREBASE_CLIENT_EMAIL");
  if (!rawPrivateKey) missing.push("FIREBASE_PRIVATE_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Firebase Admin configuration is incomplete. Missing environment variable(s): ${missing.join(", ")}.`,
    );
  }

  const publicProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (publicProjectId && publicProjectId !== projectId) {
    throw new Error(
      `Firebase project mismatch: FIREBASE_PROJECT_ID ("${projectId}") does not match NEXT_PUBLIC_FIREBASE_PROJECT_ID ("${publicProjectId}").`,
    );
  }

  const privateKey = rawPrivateKey!
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "\n");

  const app = initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });

  if (!globalForFirebase.__adminDbConfigured) {
    getFirestore(app).settings({ ignoreUndefinedProperties: true });
    globalForFirebase.__adminDbConfigured = true;
  }

  return app;
}

export const adminAuth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    const auth = getAuth(getAdminApp());
    const value = Reflect.get(auth, prop, auth);
    return typeof value === "function" ? value.bind(auth) : value;
  },
});

export const adminDb: Firestore = new Proxy({} as Firestore, {
  get(_target, prop) {
    const db = getFirestore(getAdminApp());
    const value = Reflect.get(db, prop, db);
    return typeof value === "function" ? value.bind(db) : value;
  },
});
