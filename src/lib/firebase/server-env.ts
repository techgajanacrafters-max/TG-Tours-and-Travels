import "server-only";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

interface CloudflareContextLike {
  env?: Record<string, unknown>;
  getStore?: () => { env?: Record<string, unknown> } | undefined;
}

interface SecretStoreBinding {
  get: () => Promise<unknown>;
}

function getCloudflareEnv(): Record<string, unknown> | undefined {
  const ctx = (globalThis as Record<symbol, CloudflareContextLike | undefined>)[
    CLOUDFLARE_CONTEXT_SYMBOL
  ];
  if (!ctx) return undefined;
  if (typeof ctx.getStore === "function") {
    return ctx.getStore()?.env;
  }
  return ctx.env;
}

function isSecretStoreBinding(raw: unknown): raw is SecretStoreBinding {
  return (
    typeof raw === "object" &&
    raw !== null &&
    typeof (raw as Partial<SecretStoreBinding>).get === "function"
  );
}

function normalizeValue(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/^["']|["']$/g, "").replace(/,$/, "");
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Static property accesses ensure Next.js/webpack DefinePlugin can inline
 * build-time NEXT_PUBLIC_* values and OpenNext env shims resolve cleanly.
 */
function readStaticProcessEnv(key: string): string | undefined {
  switch (key) {
    case "FIREBASE_PROJECT_ID":
      return process.env.FIREBASE_PROJECT_ID;
    case "FIREBASE_CLIENT_EMAIL":
      return process.env.FIREBASE_CLIENT_EMAIL;
    case "FIREBASE_PRIVATE_KEY":
      return process.env.FIREBASE_PRIVATE_KEY;
    case "NEXT_PUBLIC_FIREBASE_PROJECT_ID":
      return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    case "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET":
      return process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    default:
      return process.env[key];
  }
}

/**
 * Reads a server environment variable synchronously and lazily at request time.
 * Checks Node.js `process.env` first, then falls back to Cloudflare Workers
 * runtime `env` exposed by OpenNext via `Symbol.for("__cloudflare-context__")`.
 */
export function getServerEnv(key: string): string | undefined {
  const fromProcess = normalizeValue(readStaticProcessEnv(key));
  if (fromProcess !== undefined) {
    return fromProcess;
  }

  const cfEnv = getCloudflareEnv();
  if (cfEnv && key in cfEnv) {
    return normalizeValue(cfEnv[key]);
  }

  return undefined;
}

/**
 * Reads a server environment variable asynchronously at request time.
 * Supports both plain string bindings and Cloudflare Secrets Store `.get()` bindings.
 */
export async function getServerEnvAsync(key: string): Promise<string | undefined> {
  const fromProcess = normalizeValue(readStaticProcessEnv(key));
  if (fromProcess !== undefined) {
    return fromProcess;
  }

  const cfEnv = getCloudflareEnv();
  if (cfEnv && key in cfEnv) {
    const raw = cfEnv[key];
    if (isSecretStoreBinding(raw)) {
      const resolved = await raw.get();
      return normalizeValue(resolved);
    }
    return normalizeValue(raw);
  }

  return undefined;
}

export type EnvVarState = "present" | "empty" | "missing";
export type EnvValueType = "string" | "secret-store" | "object" | "none";

export interface EnvVarDiagnostic {
  state: EnvVarState;
  source: "process.env" | "cloudflare-context" | "none";
  valueType: EnvValueType;
}

export interface FirebaseAdminEnvStatus {
  hasCloudflareContext: boolean;
  FIREBASE_PROJECT_ID: EnvVarDiagnostic;
  FIREBASE_CLIENT_EMAIL: EnvVarDiagnostic;
  FIREBASE_PRIVATE_KEY: EnvVarDiagnostic;
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: EnvVarDiagnostic;
}

function diagnoseVar(key: string): EnvVarDiagnostic {
  const rawProc = readStaticProcessEnv(key);
  if (rawProc !== undefined) {
    return {
      state: normalizeValue(rawProc) ? "present" : "empty",
      source: "process.env",
      valueType: "string",
    };
  }

  const cfEnv = getCloudflareEnv();
  if (cfEnv && key in cfEnv) {
    const raw = cfEnv[key];
    if (isSecretStoreBinding(raw)) {
      return {
        state: "present",
        source: "cloudflare-context",
        valueType: "secret-store",
      };
    }
    return {
      state: normalizeValue(raw) ? "present" : "empty",
      source: "cloudflare-context",
      valueType: typeof raw === "string" ? "string" : "object",
    };
  }

  return { state: "missing", source: "none", valueType: "none" };
}

async function diagnoseVarAsync(key: string): Promise<EnvVarDiagnostic> {
  const syncDiag = diagnoseVar(key);
  if (syncDiag.valueType !== "secret-store") {
    return syncDiag;
  }

  const resolved = await getServerEnvAsync(key);
  return {
    state: resolved ? "present" : "empty",
    source: "cloudflare-context",
    valueType: "secret-store",
  };
}

/** Safe diagnostic reporting only availability state, source, and type — never credential values. */
export function getFirebaseAdminEnvStatus(): FirebaseAdminEnvStatus {
  return {
    hasCloudflareContext: getCloudflareEnv() !== undefined,
    FIREBASE_PROJECT_ID: diagnoseVar("FIREBASE_PROJECT_ID"),
    FIREBASE_CLIENT_EMAIL: diagnoseVar("FIREBASE_CLIENT_EMAIL"),
    FIREBASE_PRIVATE_KEY: diagnoseVar("FIREBASE_PRIVATE_KEY"),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: diagnoseVar("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  };
}

export async function getFirebaseAdminEnvStatusAsync(): Promise<FirebaseAdminEnvStatus> {
  const [projectId, clientEmail, privateKey, publicProjectId] = await Promise.all([
    diagnoseVarAsync("FIREBASE_PROJECT_ID"),
    diagnoseVarAsync("FIREBASE_CLIENT_EMAIL"),
    diagnoseVarAsync("FIREBASE_PRIVATE_KEY"),
    diagnoseVarAsync("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  ]);

  return {
    hasCloudflareContext: getCloudflareEnv() !== undefined,
    FIREBASE_PROJECT_ID: projectId,
    FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY: privateKey,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: publicProjectId,
  };
}

export interface FirebaseAdminCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function validateAndFormatCredentials(
  projectId: string | undefined,
  clientEmail: string | undefined,
  rawPrivateKey: string | undefined,
  publicProjectId: string | undefined,
  status: FirebaseAdminEnvStatus,
): FirebaseAdminCredentials {
  const missing: string[] = [];
  if (!projectId) missing.push("FIREBASE_PROJECT_ID");
  if (!clientEmail) missing.push("FIREBASE_CLIENT_EMAIL");
  if (!rawPrivateKey) missing.push("FIREBASE_PRIVATE_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Firebase Admin configuration is incomplete. Missing environment variable(s): ${missing.join(", ")}. Diagnostic: ${JSON.stringify(status)}`,
    );
  }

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

export function getFirebaseAdminCredentials(): FirebaseAdminCredentials {
  return validateAndFormatCredentials(
    getServerEnv("FIREBASE_PROJECT_ID"),
    getServerEnv("FIREBASE_CLIENT_EMAIL"),
    getServerEnv("FIREBASE_PRIVATE_KEY"),
    getServerEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
    getFirebaseAdminEnvStatus(),
  );
}

export async function getFirebaseAdminCredentialsAsync(): Promise<FirebaseAdminCredentials> {
  const [projectId, clientEmail, rawPrivateKey, publicProjectId] = await Promise.all([
    getServerEnvAsync("FIREBASE_PROJECT_ID"),
    getServerEnvAsync("FIREBASE_CLIENT_EMAIL"),
    getServerEnvAsync("FIREBASE_PRIVATE_KEY"),
    getServerEnvAsync("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  ]);

  const missing = !projectId || !clientEmail || !rawPrivateKey;
  const status = missing
    ? await getFirebaseAdminEnvStatusAsync()
    : getFirebaseAdminEnvStatus();

  return validateAndFormatCredentials(
    projectId,
    clientEmail,
    rawPrivateKey,
    publicProjectId,
    status,
  );
}
