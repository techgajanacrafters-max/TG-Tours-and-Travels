import "server-only";
import { importPKCS8, SignJWT } from "jose";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const cleanEnv = (value?: unknown) =>
  typeof value === "string"
    ? value.trim().replace(/,\s*$/, "").replace(/^["']|["']$/g, "").trim()
    : undefined;

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = [
  "https://www.googleapis.com/auth/datastore",
  "https://www.googleapis.com/auth/identitytoolkit",
  "https://www.googleapis.com/auth/devstorage.read_only",
].join(" ");

type CachedToken = {
  accessToken: string;
  expiresAtMs: number;
};

let cachedToken: CachedToken | null = null;
let inFlightToken: Promise<string> | null = null;

function readSyncEnv(key: string): string | undefined {
  try {
    const ctx = getCloudflareContext({ async: false });
    const cfVal = cleanEnv((ctx?.env as Record<string, unknown> | undefined)?.[key]);
    if (cfVal) return cfVal;
  } catch {
    // Not in Cloudflare Workers request context (e.g. local Node / build)
  }
  return cleanEnv(process.env[key]);
}

async function readAsyncEnv(key: string): Promise<string | undefined> {
  try {
    const ctx = await getCloudflareContext({ async: true });
    const cfVal = cleanEnv((ctx?.env as Record<string, unknown> | undefined)?.[key]);
    if (cfVal) return cfVal;
  } catch {
    // Fallback to sync / process.env
  }
  return readSyncEnv(key);
}

export async function getFirebaseAdminCredentialsAsync(): Promise<{
  projectId: string;
  clientEmail: string;
  privateKey: string;
}> {
  const [
    p1,
    p2,
    p3,
    e1,
    e2,
    k1,
    k2,
  ] = await Promise.all([
    readAsyncEnv("FIREBASE_PROJECT_ID"),
    readAsyncEnv("FIREBASE_ADMIN_PROJECT_ID"),
    readAsyncEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
    readAsyncEnv("FIREBASE_CLIENT_EMAIL"),
    readAsyncEnv("FIREBASE_ADMIN_CLIENT_EMAIL"),
    readAsyncEnv("FIREBASE_PRIVATE_KEY"),
    readAsyncEnv("FIREBASE_ADMIN_PRIVATE_KEY"),
  ]);

  const projectId = p1 || p2 || p3;
  const clientEmail = e1 || e2;
  const privateKey = (k1 || k2)
    ?.replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n");

  const missing: string[] = [];
  if (!projectId) missing.push("FIREBASE_ADMIN_PROJECT_ID");
  if (!clientEmail) missing.push("FIREBASE_ADMIN_CLIENT_EMAIL");
  if (!privateKey) missing.push("FIREBASE_ADMIN_PRIVATE_KEY");

  if (missing.length > 0 || !projectId || !clientEmail || !privateKey) {
    throw new Error(
      `Firebase Admin service-account credentials are incomplete. Missing: ${missing.join(", ")}.`,
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function getFirebaseAdminCredentials(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} {
  const projectId =
    readSyncEnv("FIREBASE_PROJECT_ID") ||
    readSyncEnv("FIREBASE_ADMIN_PROJECT_ID") ||
    readSyncEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  const clientEmail =
    readSyncEnv("FIREBASE_CLIENT_EMAIL") ||
    readSyncEnv("FIREBASE_ADMIN_CLIENT_EMAIL");
  const privateKey = (
    readSyncEnv("FIREBASE_PRIVATE_KEY") ||
    readSyncEnv("FIREBASE_ADMIN_PRIVATE_KEY")
  )
    ?.replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n");

  const missing: string[] = [];
  if (!projectId) missing.push("FIREBASE_ADMIN_PROJECT_ID");
  if (!clientEmail) missing.push("FIREBASE_ADMIN_CLIENT_EMAIL");
  if (!privateKey) missing.push("FIREBASE_ADMIN_PRIVATE_KEY");

  if (missing.length > 0 || !projectId || !clientEmail || !privateKey) {
    throw new Error(
      `Firebase Admin service-account credentials are incomplete. Missing: ${missing.join(", ")}.`,
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function getFirebaseProjectId(): string {
  const projectId =
    readSyncEnv("FIREBASE_PROJECT_ID") ||
    readSyncEnv("FIREBASE_ADMIN_PROJECT_ID") ||
    readSyncEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!projectId) {
    throw new Error("Firebase project ID is missing from environment variables.");
  }
  return projectId;
}

export async function getGoogleAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedToken && now < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.accessToken;
  }
  if (inFlightToken) {
    return inFlightToken;
  }

  inFlightToken = (async () => {
    try {
      const { clientEmail, privateKey } = await getFirebaseAdminCredentialsAsync();
      const key = await importPKCS8(privateKey, "RS256");
      const iat = Math.floor(Date.now() / 1000);
      const assertion = await new SignJWT({ scope: SCOPES })
        .setProtectedHeader({ alg: "RS256", typ: "JWT" })
        .setIssuer(clientEmail)
        .setSubject(clientEmail)
        .setAudience(TOKEN_URL)
        .setIssuedAt(iat)
        .setExpirationTime(iat + 3600)
        .sign(key);

      const body = new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      });

      const res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Google OAuth2 token exchange failed (${res.status}): ${text}`);
      }

      const data = (await res.json()) as { access_token: string; expires_in?: number };
      cachedToken = {
        accessToken: data.access_token,
        expiresAtMs: Date.now() + (data.expires_in ?? 3600) * 1000,
      };
      return cachedToken.accessToken;
    } finally {
      inFlightToken = null;
    }
  })();

  return inFlightToken;
}
