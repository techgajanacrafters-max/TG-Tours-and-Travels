import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirebaseAdminCredentials } from "./server-env";

export function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const { projectId, clientEmail, privateKey } = getFirebaseAdminCredentials();

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
}

export const adminAuth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    const auth = getAuth(getAdminApp());
    const value = Reflect.get(auth, prop, auth);
    return typeof value === "function" ? value.bind(auth) : value;
  },
});
