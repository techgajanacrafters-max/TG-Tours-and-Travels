import "server-only";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const cleanEnv = (value?: string) =>
  value?.trim().replace(/,\s*$/, "").replace(/^["']|["']$/g, "").trim();

let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function getAdminApp(): App {
  if (cachedApp) return cachedApp;

  const isNew = getApps().length === 0;
  if (!isNew) {
    cachedApp = getApp();
    return cachedApp;
  }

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

  if (clientEmail || privateKey) {
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        "Firebase Admin service-account credentials are incomplete. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY together.",
      );
    }

    cachedApp = initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
    return cachedApp;
  }

  cachedApp = initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
  return cachedApp;
}

function getAdminAuthInstance(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getAdminApp());
  }
  return cachedAuth;
}

function getAdminDbInstance(): Firestore {
  if (!cachedDb) {
    const db = getFirestore(getAdminApp());
    // settings() may only be called once, so it's guarded against hot reload / singleton init
    db.settings({ ignoreUndefinedProperties: true, preferRest: true });
    cachedDb = db;
  }
  return cachedDb;
}

function lazyProxy<T extends object>(getTarget: () => T): T {
  return new Proxy({} as T, {
    get(_t, prop) {
      const target = getTarget();
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export const adminAuth: Auth = lazyProxy(getAdminAuthInstance);
export const adminDb: Firestore = lazyProxy(getAdminDbInstance);