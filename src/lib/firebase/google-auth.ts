import "server-only";
import { importPKCS8, SignJWT } from "jose";

const cleanEnv = (value?: string) =>
  value?.trim().replace(/,\s*$/, "").replace(/^["']|["']$/g, "").trim();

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

export function getFirebaseAdminCredentials(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} {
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
  )
    ?.replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin service-account credentials are incomplete. Set FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, and FIREBASE_ADMIN_PRIVATE_KEY (or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).",
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function getFirebaseProjectId(): string {
  const projectId =
    cleanEnv(process.env.FIREBASE_PROJECT_ID) ||
    cleanEnv(process.env.FIREBASE_ADMIN_PROJECT_ID) ||
    cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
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
      const { clientEmail, privateKey } = getFirebaseAdminCredentials();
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
