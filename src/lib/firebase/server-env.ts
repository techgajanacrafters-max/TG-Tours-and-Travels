import "server-only";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

interface CloudflareContextLike {
  env?: Record<string, unknown>;
}

function getCloudflareEnv(): Record<string, unknown> | undefined {
  const ctx = (globalThis as Record<symbol, CloudflareContextLike | undefined>)[
    CLOUDFLARE_CONTEXT_SYMBOL
  ];
  return ctx?.env;
}

function normalizeValue(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/^["']|["']$/g, "").replace(/,$/, "");
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Reads a server environment variable lazily at request time.
 * Checks Node.js `process.env` first, then falls back to Cloudflare Workers
 * runtime `env` exposed by OpenNext via `Symbol.for("__cloudflare-context__")`.
 */
export function getServerEnv(key: string): string | undefined {
  const fromProcess = normalizeValue(process.env[key]);
  if (fromProcess !== undefined) {
    return fromProcess;
  }

  const cfEnv = getCloudflareEnv();
  if (cfEnv && key in cfEnv) {
    return normalizeValue(cfEnv[key]);
  }

  return undefined;
}

export interface FirebaseAdminEnvStatus {
  FIREBASE_PROJECT_ID: boolean;
  FIREBASE_CLIENT_EMAIL: boolean;
  FIREBASE_PRIVATE_KEY: boolean;
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: boolean;
  hasCloudflareContext: boolean;
}

/** Safe diagnostic reporting only boolean availability — never credential values. */
export function getFirebaseAdminEnvStatus(): FirebaseAdminEnvStatus {
  return {
    FIREBASE_PROJECT_ID: getServerEnv("FIREBASE_PROJECT_ID") !== undefined,
    FIREBASE_CLIENT_EMAIL: getServerEnv("FIREBASE_CLIENT_EMAIL") !== undefined,
    FIREBASE_PRIVATE_KEY: getServerEnv("FIREBASE_PRIVATE_KEY") !== undefined,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: getServerEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID") !== undefined,
    hasCloudflareContext: getCloudflareEnv() !== undefined,
  };
}

export interface FirebaseAdminCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export function getFirebaseAdminCredentials(): FirebaseAdminCredentials {
  const projectId = getServerEnv("FIREBASE_PROJECT_ID");
  const clientEmail = getServerEnv("FIREBASE_CLIENT_EMAIL");
  const rawPrivateKey = getServerEnv("FIREBASE_PRIVATE_KEY");

  const missing: string[] = [];
  if (!projectId) missing.push("FIREBASE_PROJECT_ID");
  if (!clientEmail) missing.push("FIREBASE_CLIENT_EMAIL");
  if (!rawPrivateKey) missing.push("FIREBASE_PRIVATE_KEY");

  if (missing.length > 0) {
    const status = getFirebaseAdminEnvStatus();
    throw new Error(
      `Firebase Admin configuration is incomplete. Missing environment variable(s): ${missing.join(", ")}. Availability: ${JSON.stringify(status)}`,
    );
  }

  const publicProjectId = getServerEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (publicProjectId && publicProjectId !== projectId) {
    throw new Error(
      `Firebase project mismatch: FIREBASE_PROJECT_ID ("${projectId}") does not match NEXT_PUBLIC_FIREBASE_PROJECT_ID ("${publicProjectId}").`,
    );
  }

  const privateKey = rawPrivateKey!.replace(/\\n/g, "\n");
  return {
    projectId: projectId!,
    clientEmail: clientEmail!,
    privateKey,
  };
}
