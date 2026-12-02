import "server-only";
import { getFirebaseAdminCredentialsAsync } from "./server-env";

/* -------------------------------------------------------------------------- */
/*  Cloudflare Workers-compatible Firebase Auth REST + Web Crypto Client      */
/*  Zero Node http/https/http2 dependencies — uses fetch + crypto.subtle.     */
/* -------------------------------------------------------------------------- */

const IDENTITY_TOOLKIT_SCOPE = "https://www.googleapis.com/auth/identitytoolkit";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ID_TOKEN_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const SESSION_COOKIE_JWKS_URL =
  "https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys";

export class FirebaseAuthRestError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "FirebaseAuthRestError";
    this.code = code;
    this.status = status;
  }
}

export interface RestUserRecord {
  uid: string;
  email?: string;
  emailVerified: boolean;
  displayName?: string;
  disabled: boolean;
  customClaims?: Record<string, unknown>;
  tokensValidAfterTime?: string;
  metadata: {
    creationTime?: string;
    lastSignInTime?: string;
  };
  providerData: Array<{
    uid: string;
    email?: string;
    displayName?: string;
    providerId: string;
  }>;
}

export interface RestDecodedIdToken {
  aud: string;
  auth_time: number;
  email?: string;
  email_verified?: boolean;
  exp: number;
  iat: number;
  iss: string;
  sub: string;
  uid: string;
  name?: string;
  [key: string]: unknown;
}

/* ---------- Base64URL & PEM Helpers ---------- */

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecodeBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlDecodeJson<T>(input: string): T {
  const bytes = base64UrlDecodeBytes(input);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/* ---------- Service Account OAuth2 Token (Web Crypto RS256) ---------- */

let cachedOAuth: { accessToken: string; expiresAtMs: number; projectId: string } | null = null;
let cachedSigningKey: { pem: string; key: CryptoKey } | null = null;

async function getOAuthAccessToken(): Promise<{ accessToken: string; projectId: string }> {
  const { projectId, clientEmail, privateKey } = await getFirebaseAdminCredentialsAsync();

  if (cachedOAuth && cachedOAuth.projectId === projectId && Date.now() < cachedOAuth.expiresAtMs - 60_000) {
    return { accessToken: cachedOAuth.accessToken, projectId };
  }

  if (!cachedSigningKey || cachedSigningKey.pem !== privateKey) {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      pemToArrayBuffer(privateKey),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
    cachedSigningKey = { pem: privateKey, key };
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: IDENTITY_TOOLKIT_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cachedSigningKey.key,
    new TextEncoder().encode(signingInput),
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new FirebaseAuthRestError(
      "auth/internal-error",
      `Failed to obtain Google OAuth2 token (${res.status}): ${text}`,
      res.status,
    );
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedOAuth = {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + (json.expires_in || 3600) * 1000,
    projectId,
  };
  return { accessToken: cachedOAuth.accessToken, projectId };
}

/* ---------- Google Public JWK Caching & RS256 Verification ---------- */

interface JwkCacheEntry {
  keys: Map<string, CryptoKey>;
  expiresAtMs: number;
}

const jwkCache = new Map<string, JwkCacheEntry>();

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 300_000;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 300_000;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 300_000;
}

function readDerLength(buf: Uint8Array, offset: number): { len: number; next: number } {
  let len = buf[offset++];
  if (len & 0x80) {
    const numBytes = len & 0x7f;
    len = 0;
    for (let i = 0; i < numBytes; i++) {
      len = (len << 8) | buf[offset++];
    }
  }
  return { len, next: offset };
}

function readDerElement(
  buf: Uint8Array,
  offset: number,
): { tag: number; start: number; headerEnd: number; end: number } {
  const tag = buf[offset];
  const { len, next } = readDerLength(buf, offset + 1);
  return { tag, start: offset, headerEnd: next, end: next + len };
}

function extractSpkiFromX509Pem(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN CERTIFICATE-----/g, "")
    .replace(/-----END CERTIFICATE-----/g, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const cert = readDerElement(der, 0);
  const tbs = readDerElement(der, cert.headerEnd);
  let pos = tbs.headerEnd;
  if (der[pos] === 0xa0) {
    pos = readDerElement(der, pos).end;
  }
  for (let i = 0; i < 5; i++) {
    pos = readDerElement(der, pos).end;
  }
  const spki = readDerElement(der, pos);
  return der.buffer.slice(spki.start, spki.end) as ArrayBuffer;
}

async function fetchJwks(url: string, forceRefresh = false): Promise<Map<string, CryptoKey>> {
  const cached = jwkCache.get(url);
  if (!forceRefresh && cached && Date.now() < cached.expiresAtMs) {
    return cached.keys;
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new FirebaseAuthRestError(
      "auth/internal-error",
      `Failed to fetch Firebase public keys (${res.status})`,
      res.status,
    );
  }

  const body = (await res.json()) as
    | { keys?: Array<JsonWebKey & { kid?: string }> }
    | Record<string, string>;
  const keys = new Map<string, CryptoKey>();

  if (Array.isArray((body as { keys?: unknown }).keys)) {
    for (const jwk of (body as { keys: Array<JsonWebKey & { kid?: string }> }).keys) {
      if (!jwk.kid) continue;
      const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      keys.set(jwk.kid, cryptoKey);
    }
  } else {
    for (const [kid, pem] of Object.entries(body as Record<string, string>)) {
      if (typeof pem !== "string" || !pem.includes("BEGIN CERTIFICATE")) continue;
      const spki = extractSpkiFromX509Pem(pem);
      const cryptoKey = await crypto.subtle.importKey(
        "spki",
        spki,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      keys.set(kid, cryptoKey);
    }
  }

  jwkCache.set(url, {
    keys,
    expiresAtMs: Date.now() + parseMaxAgeMs(res.headers.get("cache-control")),
  });

  return keys;
}

export async function verifyFirebaseJwt(
  token: string,
  opts: {
    jwksUrl: string;
    expectedIssuer: string;
    expectedAudience: string;
    expiredCode: string;
    invalidCode: string;
    nowSec?: number;
  },
): Promise<RestDecodedIdToken> {
  if (!token || typeof token !== "string") {
    throw new FirebaseAuthRestError(opts.invalidCode, "Token must be a non-empty string.");
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new FirebaseAuthRestError(opts.invalidCode, "JWT must have 3 segments.");
  }

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = base64UrlDecodeJson<{ alg?: string; kid?: string }>(parts[0]);
    payload = base64UrlDecodeJson<Record<string, unknown>>(parts[1]);
  } catch {
    throw new FirebaseAuthRestError(opts.invalidCode, "Unable to parse JWT header or payload.");
  }

  if (header.alg !== "RS256") {
    throw new FirebaseAuthRestError(opts.invalidCode, `Unsupported JWT algorithm: ${String(header.alg)}`);
  }
  if (!header.kid) {
    throw new FirebaseAuthRestError(opts.invalidCode, "JWT header is missing key ID (kid).");
  }

  let keys = await fetchJwks(opts.jwksUrl, false);
  let publicKey = keys.get(header.kid);
  if (!publicKey) {
    // Handle key rotation by refreshing JWKS once
    keys = await fetchJwks(opts.jwksUrl, true);
    publicKey = keys.get(header.kid);
  }
  if (!publicKey) {
    throw new FirebaseAuthRestError(opts.invalidCode, "No matching Firebase public key found for token kid.");
  }

  let signatureValid = false;
  try {
    const sigBytes = base64UrlDecodeBytes(parts[2]);
    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    signatureValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      signingInput,
    );
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw new FirebaseAuthRestError(opts.invalidCode, "JWT signature verification failed.");
  }

  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === "number" ? payload.exp : Number(payload.exp);
  const iat = typeof payload.iat === "number" ? payload.iat : Number(payload.iat);
  const authTime =
    payload.auth_time !== undefined
      ? typeof payload.auth_time === "number"
        ? payload.auth_time
        : Number(payload.auth_time)
      : iat;

  if (!Number.isFinite(exp) || exp <= now) {
    throw new FirebaseAuthRestError(opts.expiredCode, "Firebase token has expired.");
  }
  if (!Number.isFinite(iat) || iat > now + 300) {
    throw new FirebaseAuthRestError(opts.invalidCode, "Firebase token issued-at time is in the future.");
  }
  if (!Number.isFinite(authTime) || authTime > now + 300) {
    throw new FirebaseAuthRestError(opts.invalidCode, "Firebase token auth_time is invalid.");
  }
  if (payload.aud !== opts.expectedAudience) {
    throw new FirebaseAuthRestError(opts.invalidCode, "Firebase token has incorrect audience.");
  }
  if (payload.iss !== opts.expectedIssuer) {
    throw new FirebaseAuthRestError(opts.invalidCode, "Firebase token has incorrect issuer.");
  }
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new FirebaseAuthRestError(opts.invalidCode, "Firebase token has invalid subject.");
  }

  return {
    ...(payload as Record<string, unknown>),
    aud: payload.aud,
    iss: payload.iss,
    sub: payload.sub,
    uid: payload.sub,
    exp,
    iat,
    auth_time: authTime,
  };
}

/* ---------- Identity Toolkit REST Helpers ---------- */

interface RawIdentityToolkitUser {
  localId: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  disabled?: boolean;
  customAttributes?: string;
  validSince?: string;
  createdAt?: string;
  lastLoginAt?: string;
  providerUserInfo?: Array<{
    rawId?: string;
    email?: string;
    displayName?: string;
    providerId: string;
  }>;
}

function mapIdentityToolkitError(message: string, status: number): FirebaseAuthRestError {
  const upper = message.toUpperCase();
  if (upper.includes("EMAIL_EXISTS")) {
    return new FirebaseAuthRestError("auth/email-already-exists", "The email address is already in use by another account.", status);
  }
  if (upper.includes("USER_NOT_FOUND")) {
    return new FirebaseAuthRestError("auth/user-not-found", "There is no existing user record corresponding to the provided identifier.", status);
  }
  if (upper.includes("INVALID_EMAIL")) {
    return new FirebaseAuthRestError("auth/invalid-email", "The email address is improperly formatted.", status);
  }
  if (upper.includes("WEAK_PASSWORD")) {
    return new FirebaseAuthRestError("auth/weak-password", "The password must be a string with at least 6 characters.", status);
  }
  if (upper.includes("INVALID_ID_TOKEN")) {
    return new FirebaseAuthRestError("auth/invalid-id-token", "The provided Firebase ID token is invalid.", status);
  }
  if (upper.includes("USER_DISABLED")) {
    return new FirebaseAuthRestError("auth/user-disabled", "The user account has been disabled.", status);
  }
  return new FirebaseAuthRestError("auth/internal-error", `Firebase Auth REST error (${status}): ${message}`, status);
}

async function identityToolkitFetch<T>(
  method: "GET" | "POST",
  pathSuffix: string,
  body?: unknown,
): Promise<T> {
  const { accessToken, projectId } = await getOAuthAccessToken();
  const base = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}`;
  const url = `${base}${pathSuffix}`;

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const errMsg =
      (json?.error as { message?: string } | undefined)?.message || text || res.statusText;
    throw mapIdentityToolkitError(errMsg, res.status);
  }
  return json as T;
}

function toUserRecord(raw: RawIdentityToolkitUser): RestUserRecord {
  let customClaims: Record<string, unknown> | undefined;
  if (raw.customAttributes) {
    try {
      const parsed = JSON.parse(raw.customAttributes) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        customClaims = parsed;
      }
    } catch {
      // Ignore malformed customAttributes
    }
  }

  return {
    uid: raw.localId,
    email: raw.email,
    emailVerified: Boolean(raw.emailVerified),
    displayName: raw.displayName,
    disabled: Boolean(raw.disabled),
    customClaims,
    tokensValidAfterTime: raw.validSince
      ? new Date(Number(raw.validSince) * 1000).toUTCString()
      : undefined,
    metadata: {
      creationTime: raw.createdAt ? new Date(Number(raw.createdAt)).toUTCString() : undefined,
      lastSignInTime: raw.lastLoginAt ? new Date(Number(raw.lastLoginAt)).toUTCString() : undefined,
    },
    providerData: (raw.providerUserInfo ?? []).map((p) => ({
      uid: p.rawId || raw.localId,
      email: p.email,
      displayName: p.displayName,
      providerId: p.providerId,
    })),
  };
}

/* ---------- Public RestAuth Class (Matches firebase-admin/auth API) ---------- */

export class RestAuth {
  async verifyIdToken(idToken: string, checkRevoked = false): Promise<RestDecodedIdToken> {
    const { projectId } = await getFirebaseAdminCredentialsAsync();
    const decoded = await verifyFirebaseJwt(idToken, {
      jwksUrl: ID_TOKEN_JWKS_URL,
      expectedIssuer: `https://securetoken.google.com/${projectId}`,
      expectedAudience: projectId,
      expiredCode: "auth/id-token-expired",
      invalidCode: "auth/argument-error",
    });

    if (checkRevoked) {
      await this.assertNotRevokedOrDisabled(decoded, "auth/id-token-revoked");
    }

    return decoded;
  }

  async createSessionCookie(
    idToken: string,
    options: { expiresIn: number },
  ): Promise<string> {
    const validDuration = Math.floor(options.expiresIn / 1000);
    const res = await identityToolkitFetch<{ sessionCookie?: string }>(
      "POST",
      ":createSessionCookie",
      { idToken, validDuration },
    );
    if (!res.sessionCookie) {
      throw new FirebaseAuthRestError(
        "auth/internal-error",
        "Identity Toolkit did not return a sessionCookie.",
      );
    }
    return res.sessionCookie;
  }

  async verifySessionCookie(
    sessionCookie: string,
    checkRevoked = false,
  ): Promise<RestDecodedIdToken> {
    const { projectId } = await getFirebaseAdminCredentialsAsync();
    const decoded = await verifyFirebaseJwt(sessionCookie, {
      jwksUrl: SESSION_COOKIE_JWKS_URL,
      expectedIssuer: `https://session.firebase.google.com/${projectId}`,
      expectedAudience: projectId,
      expiredCode: "auth/session-cookie-expired",
      invalidCode: "auth/argument-error",
    });

    if (checkRevoked) {
      await this.assertNotRevokedOrDisabled(decoded, "auth/session-cookie-revoked");
    }

    return decoded;
  }

  private async assertNotRevokedOrDisabled(
    decoded: RestDecodedIdToken,
    revokedCode: string,
  ): Promise<void> {
    const user = await this.getUser(decoded.uid);
    if (user.disabled) {
      throw new FirebaseAuthRestError("auth/user-disabled", "The user account has been disabled.");
    }
    if (user.tokensValidAfterTime) {
      const validSinceSec = Math.floor(Date.parse(user.tokensValidAfterTime) / 1000);
      if (Number.isFinite(validSinceSec) && decoded.auth_time < validSinceSec) {
        throw new FirebaseAuthRestError(revokedCode, "The Firebase token has been revoked.");
      }
    }
  }

  async listUsers(
    maxResults = 1000,
    pageToken?: string,
  ): Promise<{ users: RestUserRecord[]; pageToken?: string }> {
    const params = new URLSearchParams({ maxResults: String(maxResults) });
    if (pageToken) params.set("nextPageToken", pageToken);
    const res = await identityToolkitFetch<{
      users?: RawIdentityToolkitUser[];
      nextPageToken?: string;
    }>("GET", `/accounts:batchGet?${params.toString()}`);

    return {
      users: (res.users ?? []).map(toUserRecord),
      ...(res.nextPageToken ? { pageToken: res.nextPageToken } : {}),
    };
  }

  async getUser(uid: string): Promise<RestUserRecord> {
    const res = await identityToolkitFetch<{ users?: RawIdentityToolkitUser[] }>(
      "POST",
      "/accounts:lookup",
      { localId: [uid] },
    );
    const user = res.users?.[0];
    if (!user) {
      throw new FirebaseAuthRestError(
        "auth/user-not-found",
        `There is no user record corresponding to the provided identifier (${uid}).`,
      );
    }
    return toUserRecord(user);
  }

  async getUserByEmail(email: string): Promise<RestUserRecord> {
    const res = await identityToolkitFetch<{ users?: RawIdentityToolkitUser[] }>(
      "POST",
      "/accounts:lookup",
      { email: [email] },
    );
    const user = res.users?.[0];
    if (!user) {
      throw new FirebaseAuthRestError(
        "auth/user-not-found",
        `There is no user record corresponding to the provided email (${email}).`,
      );
    }
    return toUserRecord(user);
  }

  async createUser(properties: {
    email?: string;
    password?: string;
    displayName?: string;
    disabled?: boolean;
    emailVerified?: boolean;
    uid?: string;
  }): Promise<RestUserRecord> {
    const body: Record<string, unknown> = {};
    if (properties.uid !== undefined) body.localId = properties.uid;
    if (properties.email !== undefined) body.email = properties.email;
    if (properties.password !== undefined) body.password = properties.password;
    if (properties.displayName !== undefined) body.displayName = properties.displayName;
    if (properties.disabled !== undefined) body.disabled = properties.disabled;
    if (properties.emailVerified !== undefined) body.emailVerified = properties.emailVerified;

    const created = await identityToolkitFetch<{ localId: string }>(
      "POST",
      "/accounts",
      body,
    );
    return this.getUser(created.localId);
  }

  async updateUser(
    uid: string,
    properties: {
      email?: string;
      password?: string;
      displayName?: string | null;
      disabled?: boolean;
      emailVerified?: boolean;
    },
  ): Promise<RestUserRecord> {
    const body: Record<string, unknown> = { localId: uid };
    const deleteAttribute: string[] = [];

    if (properties.email !== undefined) body.email = properties.email;
    if (properties.password !== undefined) body.password = properties.password;
    if (properties.disabled !== undefined) body.disableUser = properties.disabled;
    if (properties.emailVerified !== undefined) body.emailVerified = properties.emailVerified;
    if (properties.displayName === null) {
      deleteAttribute.push("DISPLAY_NAME");
    } else if (properties.displayName !== undefined) {
      body.displayName = properties.displayName;
    }
    if (deleteAttribute.length > 0) {
      body.deleteAttribute = deleteAttribute;
    }

    await identityToolkitFetch("POST", "/accounts:update", body);
    return this.getUser(uid);
  }

  async deleteUser(uid: string): Promise<void> {
    await identityToolkitFetch("POST", "/accounts:delete", { localId: uid });
  }

  async setCustomUserClaims(
    uid: string,
    customUserClaims: Record<string, unknown> | null,
  ): Promise<void> {
    await identityToolkitFetch("POST", "/accounts:update", {
      localId: uid,
      customAttributes: JSON.stringify(customUserClaims ?? {}),
    });
  }

  async revokeRefreshTokens(uid: string): Promise<void> {
    await identityToolkitFetch("POST", "/accounts:update", {
      localId: uid,
      validSince: Math.floor(Date.now() / 1000),
    });
  }
}

export const restAdminAuth = new RestAuth();
