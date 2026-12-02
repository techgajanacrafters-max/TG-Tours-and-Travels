import "server-only";
import { getFirebaseAdminCredentialsAsync } from "./server-env";

/* -------------------------------------------------------------------------- */
/*  Cloudflare Workers-compatible Firestore v1 REST Client                    */
/*  Uses Web Crypto (crypto.subtle) + fetch — zero protobufjs / gRPC / eval.  */
/* -------------------------------------------------------------------------- */

const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds: number) {
    this.seconds = Math.floor(seconds);
    this.nanoseconds = Math.floor(nanoseconds);
  }

  static now(): Timestamp {
    return Timestamp.fromMillis(Date.now());
  }

  static fromDate(date: Date): Timestamp {
    return Timestamp.fromMillis(date.getTime());
  }

  static fromMillis(milliseconds: number): Timestamp {
    const seconds = Math.floor(milliseconds / 1000);
    const nanoseconds = (milliseconds - seconds * 1000) * 1_000_000;
    return new Timestamp(seconds, nanoseconds);
  }

  toDate(): Date {
    return new Date(this.toMillis());
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000);
  }

  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }
}

type FieldValueKind = "serverTimestamp" | "delete" | "increment";

export class FieldValue {
  readonly _kind: FieldValueKind;
  readonly _operand?: number;

  private constructor(kind: FieldValueKind, operand?: number) {
    this._kind = kind;
    this._operand = operand;
  }

  static serverTimestamp(): FieldValue {
    return new FieldValue("serverTimestamp");
  }

  static delete(): FieldValue {
    return new FieldValue("delete");
  }

  static increment(n: number): FieldValue {
    return new FieldValue("increment", n);
  }
}

const fieldPathSegments = new WeakMap<FieldPath, string[]>();

export class FieldPath {
  constructor(...fieldNames: string[]) {
    fieldPathSegments.set(this, fieldNames);
  }

  static documentId(): FieldPath {
    return new FieldPath("__name__");
  }

  isEqual(other: FieldPath): boolean {
    if (this === other) return true;
    const a = fieldPathSegments.get(this) ?? [];
    const b = fieldPathSegments.get(other) ?? [];
    return a.length === b.length && a.every((seg, idx) => seg === b[idx]);
  }

  toString(): string {
    return (fieldPathSegments.get(this) ?? []).join(".");
  }
}

/* ---------- Service Account OAuth2 Token (Web Crypto RS256 JWT) ---------- */

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  projectId: string;
}

let cachedToken: CachedToken | null = null;
let cachedCryptoKey: { pem: string; key: CryptoKey } | null = null;

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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

async function getAccessToken(): Promise<{ accessToken: string; projectId: string }> {
  const { projectId, clientEmail, privateKey } = await getFirebaseAdminCredentialsAsync();

  if (cachedToken && cachedToken.projectId === projectId && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return { accessToken: cachedToken.accessToken, projectId };
  }

  if (!cachedCryptoKey || cachedCryptoKey.pem !== privateKey) {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      pemToArrayBuffer(privateKey),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
    cachedCryptoKey = { pem: privateKey, key };
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: FIRESTORE_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sigBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cachedCryptoKey.key,
    new TextEncoder().encode(signingInput),
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuffer))}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to obtain Google OAuth2 token (${res.status}): ${text}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + (json.expires_in || 3600) * 1000,
    projectId,
  };
  return { accessToken: cachedToken.accessToken, projectId };
}

/* ---------- Firestore REST Value Encoding / Decoding ---------- */

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { bytesValue: string }
  | { referenceValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

interface FieldTransform {
  fieldPath: string;
  setToServerValue?: "REQUEST_TIME";
  increment?: FirestoreValue;
}

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (val instanceof Timestamp) return { timestampValue: val.toDate().toISOString() };
  if (val instanceof Uint8Array) {
    let bin = "";
    for (let i = 0; i < val.length; i++) bin += String.fromCharCode(val[i]);
    return { bytesValue: btoa(bin) };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.filter((v) => v !== undefined).map(encodeValue) } };
  }
  if (typeof val === "object") {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeValue(val: FirestoreValue): unknown {
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return val.booleanValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return val.doubleValue;
  if ("timestampValue" in val) return Timestamp.fromDate(new Date(val.timestampValue));
  if ("stringValue" in val) return val.stringValue;
  if ("referenceValue" in val) return val.referenceValue;
  if ("bytesValue" in val) return val.bytesValue;
  if ("arrayValue" in val) return (val.arrayValue.values ?? []).map(decodeValue);
  if ("mapValue" in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return null;
}

function decodeFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeValue(v);
  }
  return out;
}

function escapeFieldSegment(seg: string): string {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(seg) ? seg : `\`${seg.replace(/`/g, "\\`")}\``;
}

function extractWriteData(
  data: Record<string, unknown>,
  prefix = "",
): {
  fields: Record<string, FirestoreValue>;
  updateMaskPaths: string[];
  transforms: FieldTransform[];
} {
  const fields: Record<string, FirestoreValue> = {};
  const updateMaskPaths: string[] = [];
  const transforms: FieldTransform[] = [];

  for (const [key, val] of Object.entries(data)) {
    if (val === undefined) continue;
    const fieldPath = prefix ? `${prefix}.${escapeFieldSegment(key)}` : escapeFieldSegment(key);

    if (val instanceof FieldValue) {
      if (val._kind === "serverTimestamp") {
        transforms.push({ fieldPath, setToServerValue: "REQUEST_TIME" });
      } else if (val._kind === "increment") {
        transforms.push({ fieldPath, increment: encodeValue(val._operand ?? 0) });
      } else if (val._kind === "delete") {
        updateMaskPaths.push(fieldPath);
      }
      continue;
    }

    if (
      val !== null &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      !(val instanceof Date) &&
      !(val instanceof Timestamp) &&
      !(val instanceof Uint8Array)
    ) {
      const nested = extractWriteData(val as Record<string, unknown>, fieldPath);
      if (Object.keys(nested.fields).length > 0) {
        fields[key] = { mapValue: { fields: nested.fields } };
      } else if (nested.updateMaskPaths.length === 0 && nested.transforms.length === 0) {
        // Empty plain object
        fields[key] = { mapValue: { fields: {} } };
        updateMaskPaths.push(fieldPath);
      }
      updateMaskPaths.push(...nested.updateMaskPaths);
      transforms.push(...nested.transforms);
      continue;
    }

    fields[key] = encodeValue(val);
    updateMaskPaths.push(fieldPath);
  }

  return { fields, updateMaskPaths, transforms };
}

function expandDottedUpdate(data: Record<string, unknown>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!k.includes(".")) {
      root[k] = v;
      continue;
    }
    const parts = k.split(".");
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]] as Record<string, unknown>;
    }
    cur[parts[parts.length - 1]] = v;
  }
  return root;
}

/* ---------- REST Helpers ---------- */

const GRPC_STATUS_CODE: Record<string, number> = {
  CANCELLED: 1,
  UNKNOWN: 2,
  INVALID_ARGUMENT: 3,
  DEADLINE_EXCEEDED: 4,
  NOT_FOUND: 5,
  ALREADY_EXISTS: 6,
  PERMISSION_DENIED: 7,
  RESOURCE_EXHAUSTED: 8,
  FAILED_PRECONDITION: 9,
  ABORTED: 10,
  OUT_OF_RANGE: 11,
  UNIMPLEMENTED: 12,
  INTERNAL: 13,
  UNAVAILABLE: 14,
  DATA_LOSS: 15,
  UNAUTHENTICATED: 16,
};

async function firestoreFetch(
  method: string,
  pathSuffix: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const { accessToken, projectId } = await getAccessToken();
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const url = pathSuffix.startsWith(":") ? `${base}${pathSuffix}` : `${base}/${pathSuffix}`;

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok && res.status !== 404) {
    const rawErr = Array.isArray(json)
      ? (json[0] as { error?: { message?: string; status?: string } } | undefined)?.error
      : (json as { error?: { message?: string; status?: string } } | null)?.error;
    const errMsg = rawErr?.message || text || res.statusText;
    const grpcCode = rawErr?.status ? GRPC_STATUS_CODE[rawErr.status] : undefined;
    const err = new Error(`Firestore REST error (${res.status}): ${errMsg}`) as Error & {
      code?: number | string;
      status?: number;
      grpcStatus?: string;
    };
    err.status = res.status;
    err.code = grpcCode ?? res.status;
    if (rawErr?.status) err.grpcStatus = rawErr.status;
    throw err;
  }
  return { status: res.status, json };
}

function randomDocId(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let id = "";
  for (let i = 0; i < bytes.length; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

function docName(projectId: string, docPath: string): string {
  return `projects/${projectId}/databases/(default)/documents/${docPath}`;
}

function docPathFromName(name: string): string {
  const marker = "/documents/";
  const idx = name.indexOf(marker);
  return idx >= 0 ? name.slice(idx + marker.length) : name;
}

/* ---------- Snapshot & Reference Classes ---------- */

export class RestDocumentSnapshot {
  readonly id: string;
  readonly ref: RestDocumentReference;
  readonly exists: boolean;
  private readonly _data: Record<string, unknown> | undefined;

  constructor(ref: RestDocumentReference, exists: boolean, data?: Record<string, unknown>) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = exists;
    this._data = data;
  }

  data(): Record<string, unknown> | undefined {
    return this._data;
  }

  get(fieldPath: string | FieldPath): unknown {
    if (!this._data) return undefined;
    const key = fieldPath instanceof FieldPath ? fieldPath.toString() : fieldPath;
    if (key === "__name__") return this.id;
    return key.split(".").reduce<unknown>((acc, part) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[part];
      return undefined;
    }, this._data);
  }
}

export class RestQuerySnapshot {
  readonly docs: RestDocumentSnapshot[];
  readonly empty: boolean;
  readonly size: number;

  constructor(docs: RestDocumentSnapshot[]) {
    this.docs = docs;
    this.empty = docs.length === 0;
    this.size = docs.length;
  }

  forEach(callback: (doc: RestDocumentSnapshot) => void): void {
    this.docs.forEach(callback);
  }
}

interface PendingWrite {
  write: Record<string, unknown>;
}

function buildWriteOps(
  projectId: string,
  docPath: string,
  mode: "set" | "merge" | "update" | "delete",
  data?: Record<string, unknown>,
): PendingWrite[] {
  const name = docName(projectId, docPath);
  if (mode === "delete") {
    return [{ write: { delete: name } }];
  }

  const normalized = mode === "update" ? expandDottedUpdate(data || {}) : data || {};
  const { fields, updateMaskPaths, transforms } = extractWriteData(normalized);

  const write: Record<string, unknown> = {
    update: { name, fields },
  };

  if (mode === "merge" || mode === "update") {
    write.updateMask = { fieldPaths: updateMaskPaths };
  }
  if (mode === "update") {
    write.currentDocument = { exists: true };
  }
  if (transforms.length > 0) {
    write.updateTransforms = transforms;
  }

  return [{ write }];
}

export class RestDocumentReference {
  readonly path: string;
  readonly id: string;

  constructor(path: string) {
    this.path = path.replace(/^\/+|\/+$/g, "");
    const parts = this.path.split("/");
    this.id = parts[parts.length - 1];
  }

  get parent(): RestCollectionReference {
    const parts = this.path.split("/");
    parts.pop();
    return new RestCollectionReference(parts.join("/"));
  }

  collection(subPath: string): RestCollectionReference {
    return new RestCollectionReference(`${this.path}/${subPath.replace(/^\/+|\/+$/g, "")}`);
  }

  async get(transaction?: string): Promise<RestDocumentSnapshot> {
    const suffix = transaction
      ? `${this.path}?transaction=${encodeURIComponent(transaction)}`
      : this.path;
    const { status, json } = await firestoreFetch("GET", suffix);
    if (status === 404 || !json) {
      return new RestDocumentSnapshot(this, false);
    }
    const doc = json as FirestoreDocument;
    return new RestDocumentSnapshot(this, true, decodeFields(doc.fields));
  }

  async set(data: Record<string, unknown>, options?: { merge?: boolean }): Promise<void> {
    const { projectId } = await getAccessToken();
    const writes = buildWriteOps(projectId, this.path, options?.merge ? "merge" : "set", data);
    await firestoreFetch("POST", ":commit", { writes: writes.map((w) => w.write) });
  }

  async update(data: Record<string, unknown>): Promise<void> {
    const { projectId } = await getAccessToken();
    const writes = buildWriteOps(projectId, this.path, "update", data);
    await firestoreFetch("POST", ":commit", { writes: writes.map((w) => w.write) });
  }

  async delete(): Promise<void> {
    await firestoreFetch("DELETE", this.path);
  }
}

/* ---------- Query Builder ---------- */

type WhereOp =
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">="
  | "in"
  | "not-in"
  | "array-contains"
  | "array-contains-any";

const OP_MAP: Record<WhereOp, string> = {
  "==": "EQUAL",
  "!=": "NOT_EQUAL",
  "<": "LESS_THAN",
  "<=": "LESS_THAN_OR_EQUAL",
  ">": "GREATER_THAN",
  ">=": "GREATER_THAN_OR_EQUAL",
  in: "IN",
  "not-in": "NOT_IN",
  "array-contains": "ARRAY_CONTAINS",
  "array-contains-any": "ARRAY_CONTAINS_ANY",
};

interface WhereClause {
  fieldPath: string;
  op: WhereOp;
  value: unknown;
}

interface OrderByClause {
  fieldPath: string;
  direction: "ASCENDING" | "DESCENDING";
}

export class RestQuery {
  protected readonly collectionPath: string;
  protected readonly isCollectionGroup: boolean;
  protected readonly wheres: WhereClause[];
  protected readonly orders: OrderByClause[];
  protected readonly limitCount?: number;
  protected readonly selectFields?: string[];
  protected readonly startAfterValues?: unknown[];

  constructor(opts: {
    collectionPath: string;
    isCollectionGroup?: boolean;
    wheres?: WhereClause[];
    orders?: OrderByClause[];
    limitCount?: number;
    selectFields?: string[];
    startAfterValues?: unknown[];
  }) {
    this.collectionPath = opts.collectionPath;
    this.isCollectionGroup = Boolean(opts.isCollectionGroup);
    this.wheres = opts.wheres ?? [];
    this.orders = opts.orders ?? [];
    this.limitCount = opts.limitCount;
    this.selectFields = opts.selectFields;
    this.startAfterValues = opts.startAfterValues;
  }

  private clone(overrides: Partial<ConstructorParameters<typeof RestQuery>[0]>): RestQuery {
    return new RestQuery({
      collectionPath: this.collectionPath,
      isCollectionGroup: this.isCollectionGroup,
      wheres: this.wheres,
      orders: this.orders,
      limitCount: this.limitCount,
      selectFields: this.selectFields,
      startAfterValues: this.startAfterValues,
      ...overrides,
    });
  }

  where(field: string | FieldPath, op: WhereOp, value: unknown): RestQuery {
    const fieldPath = field instanceof FieldPath ? field.toString() : field;
    return this.clone({ wheres: [...this.wheres, { fieldPath, op, value }] });
  }

  orderBy(field: string | FieldPath, direction: "asc" | "desc" = "asc"): RestQuery {
    const fieldPath = field instanceof FieldPath ? field.toString() : field;
    return this.clone({
      orders: [...this.orders, { fieldPath, direction: direction === "desc" ? "DESCENDING" : "ASCENDING" }],
    });
  }

  limit(n: number): RestQuery {
    return this.clone({ limitCount: n });
  }

  select(...fields: (string | FieldPath)[]): RestQuery {
    const mapped = fields.map((f) => (f instanceof FieldPath ? f.toString() : f));
    return this.clone({ selectFields: mapped.length ? mapped : ["__name__"] });
  }

  startAfter(...values: unknown[]): RestQuery {
    return this.clone({ startAfterValues: values });
  }

  private buildStructuredQuery(projectId: string): {
    parentSuffix: string;
    structuredQuery: Record<string, unknown>;
  } {
    const parts = this.collectionPath.split("/");
    const collectionId = parts[parts.length - 1];
    const parentDocPath = parts.slice(0, -1).join("/");
    const parentSuffix = parentDocPath ? `${parentDocPath}:runQuery` : ":runQuery";

    const encodeFieldValue = (fieldPath: string, value: unknown): FirestoreValue => {
      if (fieldPath === "__name__" && typeof value === "string") {
        const fullPath = value.includes("/") ? value : `${this.collectionPath}/${value}`;
        return { referenceValue: docName(projectId, fullPath) };
      }
      if (fieldPath === "__name__" && Array.isArray(value)) {
        return {
          arrayValue: {
            values: value.map((v) => {
              if (typeof v === "string") {
                const fullPath = v.includes("/") ? v : `${this.collectionPath}/${v}`;
                return { referenceValue: docName(projectId, fullPath) };
              }
              return encodeValue(v);
            }),
          },
        };
      }
      return encodeValue(value);
    };

    const sq: Record<string, unknown> = {
      from: [{ collectionId, ...(this.isCollectionGroup ? { allDescendants: true } : {}) }],
    };

    if (this.selectFields) {
      sq.select = { fields: this.selectFields.map((fieldPath) => ({ fieldPath })) };
    }

    if (this.wheres.length === 1) {
      const w = this.wheres[0];
      sq.where = {
        fieldFilter: {
          field: { fieldPath: w.fieldPath },
          op: OP_MAP[w.op],
          value: encodeFieldValue(w.fieldPath, w.value),
        },
      };
    } else if (this.wheres.length > 1) {
      sq.where = {
        compositeFilter: {
          op: "AND",
          filters: this.wheres.map((w) => ({
            fieldFilter: {
              field: { fieldPath: w.fieldPath },
              op: OP_MAP[w.op],
              value: encodeFieldValue(w.fieldPath, w.value),
            },
          })),
        },
      };
    }

    if (this.orders.length > 0) {
      sq.orderBy = this.orders.map((o) => ({
        field: { fieldPath: o.fieldPath },
        direction: o.direction,
      }));
    }

    if (this.startAfterValues && this.startAfterValues.length > 0) {
      let cursorValues: FirestoreValue[];
      if (this.startAfterValues.length === 1 && this.startAfterValues[0] instanceof RestDocumentSnapshot) {
        const snap = this.startAfterValues[0];
        cursorValues = (this.orders.length > 0 ? this.orders : [{ fieldPath: "__name__", direction: "ASCENDING" }]).map(
          (o) => (o.fieldPath === "__name__" ? { referenceValue: docName(projectId, snap.ref.path) } : encodeValue(snap.get(o.fieldPath))),
        );
      } else {
        cursorValues = this.startAfterValues.map((v, idx) => {
          const orderField = this.orders[idx]?.fieldPath ?? "__name__";
          return encodeFieldValue(orderField, v);
        });
      }
      sq.startAt = { values: cursorValues, before: false };
    }

    if (this.limitCount !== undefined) {
      sq.limit = this.limitCount;
    }

    return { parentSuffix, structuredQuery: sq };
  }

  async get(transaction?: string): Promise<RestQuerySnapshot> {
    const { projectId } = await getAccessToken();
    const { parentSuffix, structuredQuery } = this.buildStructuredQuery(projectId);
    const body: Record<string, unknown> = { structuredQuery };
    if (transaction) body.transaction = transaction;

    const { json } = await firestoreFetch("POST", parentSuffix, body);
    const rows = Array.isArray(json) ? (json as Array<{ document?: FirestoreDocument }>) : [];
    const docs: RestDocumentSnapshot[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      const ref = new RestDocumentReference(docPathFromName(row.document.name));
      docs.push(new RestDocumentSnapshot(ref, true, decodeFields(row.document.fields)));
    }
    return new RestQuerySnapshot(docs);
  }

  count() {
    return {
      get: async (): Promise<{ data: () => { count: number } }> => {
        const { projectId } = await getAccessToken();
        const { parentSuffix, structuredQuery } = this.buildStructuredQuery(projectId);
        const aggSuffix = parentSuffix.replace(":runQuery", ":runAggregationQuery");
        const { json } = await firestoreFetch("POST", aggSuffix, {
          structuredAggregationQuery: {
            structuredQuery,
            aggregations: [{ alias: "count", count: {} }],
          },
        });
        const rows = Array.isArray(json)
          ? (json as Array<{ result?: { aggregateFields?: { count?: FirestoreValue } } }>)
          : [];
        const rawCount = rows[0]?.result?.aggregateFields?.count;
        const count = rawCount ? Number(decodeValue(rawCount) ?? 0) : 0;
        return { data: () => ({ count }) };
      },
    };
  }
}

export class RestCollectionReference extends RestQuery {
  readonly path: string;
  readonly id: string;

  constructor(path: string) {
    const clean = path.replace(/^\/+|\/+$/g, "");
    super({ collectionPath: clean });
    this.path = clean;
    const parts = clean.split("/");
    this.id = parts[parts.length - 1];
  }

  doc(id?: string): RestDocumentReference {
    return new RestDocumentReference(`${this.path}/${id || randomDocId()}`);
  }

  async add(data: Record<string, unknown>): Promise<RestDocumentReference> {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

/* ---------- Batch & Transaction ---------- */

export class RestWriteBatch {
  private readonly ops: Array<{ mode: "set" | "merge" | "update" | "delete"; path: string; data?: Record<string, unknown> }> = [];

  set(ref: RestDocumentReference, data: Record<string, unknown>, options?: { merge?: boolean }): this {
    this.ops.push({ mode: options?.merge ? "merge" : "set", path: ref.path, data });
    return this;
  }

  update(ref: RestDocumentReference, data: Record<string, unknown>): this {
    this.ops.push({ mode: "update", path: ref.path, data });
    return this;
  }

  delete(ref: RestDocumentReference): this {
    this.ops.push({ mode: "delete", path: ref.path });
    return this;
  }

  async commit(): Promise<void> {
    if (this.ops.length === 0) return;
    const { projectId } = await getAccessToken();
    const writes = this.ops.flatMap((op) => buildWriteOps(projectId, op.path, op.mode, op.data).map((w) => w.write));
    const BATCH_MAX_WRITES = 500;
    for (let i = 0; i < writes.length; i += BATCH_MAX_WRITES) {
      await firestoreFetch("POST", ":commit", { writes: writes.slice(i, i + BATCH_MAX_WRITES) });
    }
  }
}

export class RestTransaction {
  private readonly transactionId: string;
  private readonly ops: Array<{ mode: "set" | "merge" | "update" | "delete"; path: string; data?: Record<string, unknown> }> = [];

  constructor(transactionId: string) {
    this.transactionId = transactionId;
  }

  async get(target: RestDocumentReference): Promise<RestDocumentSnapshot>;
  async get(target: RestQuery): Promise<RestQuerySnapshot>;
  async get(target: RestDocumentReference | RestQuery): Promise<RestDocumentSnapshot | RestQuerySnapshot> {
    if (target instanceof RestDocumentReference) {
      return target.get(this.transactionId);
    }
    return target.get(this.transactionId);
  }

  set(ref: RestDocumentReference, data: Record<string, unknown>, options?: { merge?: boolean }): this {
    this.ops.push({ mode: options?.merge ? "merge" : "set", path: ref.path, data });
    return this;
  }

  update(ref: RestDocumentReference, data: Record<string, unknown>): this {
    this.ops.push({ mode: "update", path: ref.path, data });
    return this;
  }

  delete(ref: RestDocumentReference): this {
    this.ops.push({ mode: "delete", path: ref.path });
    return this;
  }

  async _commit(): Promise<void> {
    const { projectId } = await getAccessToken();
    const writes = this.ops.flatMap((op) => buildWriteOps(projectId, op.path, op.mode, op.data).map((w) => w.write));
    await firestoreFetch("POST", ":commit", { transaction: this.transactionId, writes });
  }
}

/* ---------- Top-Level AdminDb Client ---------- */

export class RestFirestore {
  collection(path: string): RestCollectionReference {
    return new RestCollectionReference(path);
  }

  collectionGroup(collectionId: string): RestQuery {
    return new RestQuery({ collectionPath: collectionId, isCollectionGroup: true });
  }

  doc(path: string): RestDocumentReference {
    return new RestDocumentReference(path);
  }

  async getAll(...refs: RestDocumentReference[]): Promise<RestDocumentSnapshot[]> {
    if (refs.length === 0) return [];
    const { projectId } = await getAccessToken();
    const uniqueNames = Array.from(new Set(refs.map((r) => docName(projectId, r.path))));
    const byPath = new Map<string, RestDocumentSnapshot>();
    const BATCH_GET_MAX = 100;

    for (let i = 0; i < uniqueNames.length; i += BATCH_GET_MAX) {
      const chunk = uniqueNames.slice(i, i + BATCH_GET_MAX);
      const { json } = await firestoreFetch("POST", ":batchGet", { documents: chunk });
      const rows = Array.isArray(json)
        ? (json as Array<{ found?: FirestoreDocument; missing?: string }>)
        : [];
      for (const row of rows) {
        if (row.found) {
          const p = docPathFromName(row.found.name);
          byPath.set(p, new RestDocumentSnapshot(new RestDocumentReference(p), true, decodeFields(row.found.fields)));
        } else if (row.missing) {
          const p = docPathFromName(row.missing);
          byPath.set(p, new RestDocumentSnapshot(new RestDocumentReference(p), false));
        }
      }
    }

    return refs.map((r) => byPath.get(r.path) ?? new RestDocumentSnapshot(r, false));
  }

  async listCollections(): Promise<Array<{ id: string }>> {
    const { json } = await firestoreFetch("POST", ":listCollectionIds", {});
    const ids = (json as { collectionIds?: string[] })?.collectionIds ?? [];
    return ids.map((id) => ({ id }));
  }

  batch(): RestWriteBatch {
    return new RestWriteBatch();
  }

  async runTransaction<T>(updateFunction: (tx: RestTransaction) => Promise<T>): Promise<T> {
    const maxAttempts = 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { json } = await firestoreFetch("POST", ":beginTransaction", {
        options: { readWrite: {} },
      });
      const txId = (json as { transaction: string }).transaction;
      const tx = new RestTransaction(txId);
      const result = await updateFunction(tx);
      try {
        await tx._commit();
        return result;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 409 && attempt < maxAttempts - 1) {
          continue;
        }
        throw err;
      }
    }
    throw new Error("Firestore transaction aborted after max retries");
  }
}

export const restAdminDb = new RestFirestore();
