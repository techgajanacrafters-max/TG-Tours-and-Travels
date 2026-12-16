import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const cleanEnv = (value?: string) =>
  value?.trim().replace(/,\s*$/, "").replace(/^["']|["']$/g, "").trim();

const config = {
  apiKey: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
  authDomain: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID),
  appId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_APP_ID),
};

const requiredConfig = [
  ["NEXT_PUBLIC_FIREBASE_API_KEY", config.apiKey],
  ["NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", config.authDomain],
  ["NEXT_PUBLIC_FIREBASE_PROJECT_ID", config.projectId],
  ["NEXT_PUBLIC_FIREBASE_APP_ID", config.appId],
] as const;
const missingConfig = requiredConfig
  .filter(([, value]) => !value)
  .map(([key]) => key);

if (missingConfig.length > 0) {
  throw new Error(
    `Firebase client configuration is missing: ${missingConfig.join(", ")}. Set these values in your environment.`,
  );
}

const app = getApps().length ? getApp() : initializeApp(config);
export const clientAuth = getAuth(app);