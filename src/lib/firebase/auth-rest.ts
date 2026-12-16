import "server-only";
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  importX509,
  jwtVerify,
  type JWTPayload,
} from "jose";
import { getFirebaseProjectId, getGoogleAccessToken } from "./google-auth";

const IDENTITY_TOOLKIT_BASE = "https://identitytoolkit.googleapis.com/v1";
const ID_TOKEN_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const SESSION_COOKIE_CERTS_URL =
  "https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys";

const idTokenJWKS = createRemoteJWKSet(new URL(ID_TOKEN_JWKS_URL));

type CertCache = {
  certs: Record<string, string>;
  expiresAtMs: number;
};
let sessionCertCache: CertCache | null = null;

async function getSessionCookieCert(kid: string): Promise<string> {
  const now = Date.now();
  if (!sessionCertCache || now >= sessionCertCache.expiresAtMs || !sessionCertCache.certs[kid]) {
    const res = await fetch(SESSION_COOKIE_CERTS_URL);
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase session cookie public keys (${res.status})`);
    }
    const cacheControl = res.headers.get("cache-control") ?? "";
    const maxAgeMatch = /max-age=(\d+)/.exec(cacheControl);
    const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
    const certs = (await res.json()) as Record<string, string>;
    sessionCertCache = {
      certs,
      expiresAtMs: now + maxAgeMs,
    };
  }

  const certPem = sessionCertCache.certs[kid];
  if (!certPem) {
    throw new Error(`No public key found for session cookie kid "${kid}"`);
  }
  return certPem;
}

export class FirebaseAuthRestError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "FirebaseAuthRestError";
    this.code = code;
  }
}

export type UserRecord = {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  disabled: boolean;
  customClaims?: Record<string, unknown>;
  tokensValidAfterTime?: string;
  metadata: {
    creationTime?: string;
    lastSignInTime?: string;
  };
};

export type DecodedIdToken = JWTPayload & {
  uid: string;
  email?: string;
  name?: string;
  auth_time: number;
  [key: string]: unknown;
};

type RawIdentityUser = {
  localId: string;
  email?: string;
  displayName?: string;
  photoUrl?: string;
  disabled?: boolean;
  customAttributes?: string;
  validSince?: string;
  createdAt?: string;
  lastLoginAt?: string;
};

function mapRawUser(u: RawIdentityUser): UserRecord {
  let customClaims: Record<string, unknown> | undefined;
  if (u.customAttributes) {
    try {
      customClaims = JSON.parse(u.customAttributes) as Record<string, unknown>;
    } catch {
      customClaims = undefined;
    }
  }
  return {
    uid: u.localId,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoUrl,
    disabled: Boolean(u.disabled),
    customClaims,
    tokensValidAfterTime: u.validSince
      ? new Date(Number(u.validSince) * 1000).toUTCString()
      : undefined,
    metadata: {
      creationTime: u.createdAt ? new Date(Number(u.createdAt)).toUTCString() : undefined,
      lastSignInTime: u.lastLoginAt ? new Date(Number(u.lastLoginAt)).toUTCString() : undefined,
    },
  };
}

function mapIdentityError(message: string): FirebaseAuthRestError {
  if (message.includes("EMAIL_EXISTS")) {
    return new FirebaseAuthRestError("auth/email-already-exists", "The email address is already in use by another account.");
  }
  if (message.includes("USER_NOT_FOUND") || message.includes("EMAIL_NOT_FOUND")) {
    return new FirebaseAuthRestError("auth/user-not-found", "There is no user record corresponding to the provided identifier.");
  }
  if (message.includes("WEAK_PASSWORD")) {
    return new FirebaseAuthRestError("auth/weak-password", "Password should be at least 6 characters.");
  }
  if (message.includes("INVALID_EMAIL")) {
    return new FirebaseAuthRestError("auth/invalid-email", "The email address is improperly formatted.");
  }
  return new FirebaseAuthRestError("auth/internal-error", message);
}

async function identityFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getGoogleAccessToken();
  const res = await fetch(`${IDENTITY_TOOLKIT_BASE}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  if (!res.ok) {
    const msg = data?.error?.message ?? `Identity Toolkit error (${res.status})`;
    throw mapIdentityError(msg);
  }
  return data as T;
}

async function assertNotRevoked(uid: string, authTime?: number) {
  const user = await authRest.getUser(uid);
  if (user.disabled) {
    throw new FirebaseAuthRestError("auth/user-disabled", "The user account has been disabled.");
  }
  if (user.tokensValidAfterTime && typeof authTime === "number") {
    const validAfterSec = Math.floor(new Date(user.tokensValidAfterTime).getTime() / 1000);
    if (authTime < validAfterSec) {
      throw new FirebaseAuthRestError("auth/session-cookie-revoked", "Session has been revoked.");
    }
  }
}

export const authRest = {
  async verifyIdToken(idToken: string, checkRevoked = false): Promise<DecodedIdToken> {
    const projectId = getFirebaseProjectId();
    const { payload } = await jwtVerify(idToken, idTokenJWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    const uid = payload.sub;
    if (!uid) {
      throw new FirebaseAuthRestError("auth/invalid-id-token", "ID token has no subject.");
    }
    if (checkRevoked) {
      await assertNotRevoked(uid, payload.auth_time as number | undefined);
    }
    return { ...payload, uid } as DecodedIdToken;
  },

  async verifySessionCookie(sessionCookie: string, checkRevoked = false): Promise<DecodedIdToken> {
    const projectId = getFirebaseProjectId();
    const header = decodeProtectedHeader(sessionCookie);
    if (!header.kid) {
      throw new FirebaseAuthRestError("auth/invalid-session-cookie", "Session cookie missing kid header.");
    }
    const certPem = await getSessionCookieCert(header.kid);
    const key = await importX509(certPem, "RS256");
    const { payload } = await jwtVerify(sessionCookie, key, {
      issuer: `https://session.firebase.google.com/${projectId}`,
      audience: projectId,
    });
    const uid = payload.sub;
    if (!uid) {
      throw new FirebaseAuthRestError("auth/invalid-session-cookie", "Session cookie has no subject.");
    }
    if (checkRevoked) {
      await assertNotRevoked(uid, payload.auth_time as number | undefined);
    }
    return { ...payload, uid } as DecodedIdToken;
  },

  async createSessionCookie(
    idToken: string,
    options: { expiresIn: number },
  ): Promise<string> {
    const projectId = getFirebaseProjectId();
    const data = await identityFetch<{ sessionCookie: string }>(
      `projects/${projectId}:createSessionCookie`,
      {
        method: "POST",
        body: JSON.stringify({
          idToken,
          validDuration: Math.floor(options.expiresIn / 1000),
        }),
      },
    );
    return data.sessionCookie;
  },

  async getUser(uid: string): Promise<UserRecord> {
    const projectId = getFirebaseProjectId();
    const data = await identityFetch<{ users?: RawIdentityUser[] }>(
      `projects/${projectId}/accounts:lookup`,
      {
        method: "POST",
        body: JSON.stringify({ localId: [uid] }),
      },
    );
    if (!data.users?.length) {
      throw new FirebaseAuthRestError("auth/user-not-found", `No user found for uid: ${uid}`);
    }
    return mapRawUser(data.users[0]);
  },

  async getUserByEmail(email: string): Promise<UserRecord> {
    const projectId = getFirebaseProjectId();
    const data = await identityFetch<{ users?: RawIdentityUser[] }>(
      `projects/${projectId}/accounts:lookup`,
      {
        method: "POST",
        body: JSON.stringify({ email: [email] }),
      },
    );
    if (!data.users?.length) {
      throw new FirebaseAuthRestError("auth/user-not-found", `No user found for email: ${email}`);
    }
    return mapRawUser(data.users[0]);
  },

  async listUsers(
    maxResults = 1000,
    pageToken?: string,
  ): Promise<{ users: UserRecord[]; pageToken?: string }> {
    const projectId = getFirebaseProjectId();
    const params = new URLSearchParams({ maxResults: String(maxResults) });
    if (pageToken) params.set("nextPageToken", pageToken);
    const data = await identityFetch<{
      users?: RawIdentityUser[];
      nextPageToken?: string;
    }>(`projects/${projectId}/accounts:batchGet?${params.toString()}`, {
      method: "GET",
    });
    return {
      users: (data.users ?? []).map(mapRawUser),
      ...(data.nextPageToken ? { pageToken: data.nextPageToken } : {}),
    };
  },

  async createUser(properties: {
    email: string;
    password: string;
    displayName?: string;
    disabled?: boolean;
  }): Promise<UserRecord> {
    const projectId = getFirebaseProjectId();
    const data = await identityFetch<{ localId: string }>(
      `projects/${projectId}/accounts`,
      {
        method: "POST",
        body: JSON.stringify({
          email: properties.email,
          password: properties.password,
          ...(properties.displayName !== undefined ? { displayName: properties.displayName } : {}),
          ...(properties.disabled !== undefined ? { disableUser: properties.disabled } : {}),
        }),
      },
    );
    return authRest.getUser(data.localId);
  },

  async updateUser(
    uid: string,
    properties: {
      email?: string;
      password?: string;
      displayName?: string;
      disabled?: boolean;
    },
  ): Promise<UserRecord> {
    const projectId = getFirebaseProjectId();
    await identityFetch(`projects/${projectId}/accounts:update`, {
      method: "POST",
      body: JSON.stringify({
        localId: uid,
        ...(properties.email !== undefined ? { email: properties.email } : {}),
        ...(properties.password !== undefined ? { password: properties.password } : {}),
        ...(properties.displayName !== undefined ? { displayName: properties.displayName } : {}),
        ...(properties.disabled !== undefined ? { disableUser: properties.disabled } : {}),
      }),
    });
    return authRest.getUser(uid);
  },

  async deleteUser(uid: string): Promise<void> {
    const projectId = getFirebaseProjectId();
    await identityFetch(`projects/${projectId}/accounts:delete`, {
      method: "POST",
      body: JSON.stringify({ localId: uid }),
    });
  },

  async setCustomUserClaims(
    uid: string,
    customUserClaims: Record<string, unknown> | null,
  ): Promise<void> {
    const projectId = getFirebaseProjectId();
    await identityFetch(`projects/${projectId}/accounts:update`, {
      method: "POST",
      body: JSON.stringify({
        localId: uid,
        customAttributes: JSON.stringify(customUserClaims ?? {}),
      }),
    });
  },

  async revokeRefreshTokens(uid: string): Promise<void> {
    const projectId = getFirebaseProjectId();
    await identityFetch(`projects/${projectId}/accounts:update`, {
      method: "POST",
      body: JSON.stringify({
        localId: uid,
        validSince: String(Math.floor(Date.now() / 1000)),
      }),
    });
  },
};
