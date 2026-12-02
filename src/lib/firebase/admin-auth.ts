import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirebaseAdminCredentialsAsync } from "./server-env";

let initPromise: Promise<App> | null = null;

export async function getAdminAppAsync(): Promise<App> {
  if (getApps().length > 0) {
    return getApp();
  }

  if (!initPromise) {
    initPromise = (async () => {
      if (getApps().length > 0) {
        return getApp();
      }
      const { projectId, clientEmail, privateKey } =
        await getFirebaseAdminCredentialsAsync();
      return initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
    })().finally(() => {
      initPromise = null;
    });
  }

  return initPromise;
}

export const adminAuth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    return async (...args: unknown[]) => {
      const auth = getAuth(await getAdminAppAsync());
      const value = Reflect.get(auth, prop, auth);
      if (typeof value !== "function") {
        return value;
      }
      return value.apply(auth, args);
    };
  },
});
