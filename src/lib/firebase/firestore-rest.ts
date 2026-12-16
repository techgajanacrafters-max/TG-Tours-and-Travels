import "server-only";
import { getFirebaseProjectId, getGoogleAccessToken } from "./google-auth";

const FIRESTORE_BASE = "https://firestore.googleapis.com/v1";

/* ---------- Error helper ---------- */
export class FirestoreRestError extends Error {
  code: number | string;
  status: string;
  details: string;

  constructor(message: string, status: string, code: number | string) {
    super(message);
    this.name = "FirestoreRestError";
    this.status = status;
    this.code = code;
    this.details = message;
  }
}

const STATUS_TO_GRPC_CODE: Record<string, number> = {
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

async function firestoreFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getGoogleAccessToken();
  const res = await fetch(`${FIRESTORE_BASE}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    let errMsg = `Firestore REST error (${res.status})`;
    let status = "UNKNOWN";
    try {
      const raw = (await res.json()) as unknown;
      const body = (Array.isArray(raw) ? raw[0] : raw) as {
        error?: { message?: string; status?: string; code?: number };
      };
      if (body?.error?.message) errMsg = body.error.message;
      if (body?.error?.status) status = body.error.status;
    } catch {
      // ignore json parse error
    }
    const grpcCode = STATUS_TO_GRPC_CODE[status] ?? res.status;
    throw new FirestoreRestError(errMsg, status, grpcCode);
  }

  return (await res.json()) as T;
}

/* ---------- Timestamp, FieldPath, FieldValue ---------- */
export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    return Timestamp.fromDate(new Date());
  }

  static fromDate(date: Date): Timestamp {
    const ms = date.getTime();
    const seconds = Math.floor(ms / 1000);
    const nanoseconds = (ms - seconds * 1000) * 1_000_000;
    return new Timestamp(seconds, nanoseconds);
  }

  static fromMillis(ms: number): Timestamp {
    const seconds = Math.floor(ms / 1000);
    const nanoseconds = (ms - seconds * 1000) * 1_000_000;
    return new Timestamp(seconds, nanoseconds);
  }

  toDate(): Date {
    return new Date(this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000));
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000);
  }
}

export class FieldPath {
  readonly segments: string[];
  constructor(...segments: string[]) {
    this.segments = segments;
  }
  static documentId(): FieldPath {
    return new FieldPath("__name__");
  }
  toString(): string {
    return this.segments.join(".");
  }
}

type FieldValueKind =
  | { kind: "serverTimestamp" }
  | { kind: "delete" }
  | { kind: "increment"; operand: number }
  | { kind: "arrayUnion"; elements: unknown[] }
  | { kind: "arrayRemove"; elements: unknown[] };

export class FieldValue {
  readonly _sentinel: FieldValueKind;
  private constructor(sentinel: FieldValueKind) {
    this._sentinel = sentinel;
  }
  static serverTimestamp(): FieldValue {
    return new FieldValue({ kind: "serverTimestamp" });
  }
  static delete(): FieldValue {
    return new FieldValue({ kind: "delete" });
  }
  static increment(n: number): FieldValue {
    return new FieldValue({ kind: "increment", operand: n });
  }
  static arrayUnion(...elements: unknown[]): FieldValue {
    return new FieldValue({ kind: "arrayUnion", elements });
  }
  static arrayRemove(...elements: unknown[]): FieldValue {
    return new FieldValue({ kind: "arrayRemove", elements });
  }
}

/* ---------- Firestore Value encoding / decoding ---------- */
type RestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { bytesValue: string }
  | { referenceValue: string }
  | { arrayValue: { values?: RestValue[] } }
  | { mapValue: { fields?: Record<string, RestValue> } };

type RestDocument = {
  name: string;
  fields?: Record<string, RestValue>;
  createTime?: string;
  updateTime?: string;
};

type FieldTransform = {
  fieldPath: string;
  setToServerValue?: "REQUEST_TIME";
  increment?: RestValue;
  appendMissingElements?: { values: RestValue[] };
  removeAllFromArray?: { values: RestValue[] };
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function encodeValue(v: unknown): RestValue {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    if (Number.isInteger(v) && Number.isSafeInteger(v)) {
      return { integerValue: String(v) };
    }
    return { doubleValue: v };
  }
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Timestamp) {
    return { timestampValue: v.toDate().toISOString() };
  }
  if (v instanceof Date) {
    return { timestampValue: v.toISOString() };
  }
  if (v instanceof DocumentReference) {
    return { referenceValue: fullDocName(v.path) };
  }
  if (Array.isArray(v)) {
    return {
      arrayValue: {
        values: v.filter((x) => x !== undefined).map(encodeValue),
      },
    };
  }
  if (typeof v === "object") {
    const fields: Record<string, RestValue> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val === undefined || val instanceof FieldValue) continue;
      fields[k] = encodeValue(val);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function decodeValue(v: RestValue): unknown {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return Timestamp.fromDate(new Date(v.timestampValue));
  if ("stringValue" in v) return v.stringValue;
  if ("bytesValue" in v) return v.bytesValue;
  if ("referenceValue" in v) return v.referenceValue;
  if ("arrayValue" in v) {
    return (v.arrayValue.values ?? []).map(decodeValue);
  }
  if ("mapValue" in v) {
    return decodeFields(v.mapValue.fields ?? {});
  }
  return null;
}

function decodeFields(fields: Record<string, RestValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeValue(v);
  }
  return out;
}

function setNestedField(
  target: Record<string, unknown>,
  dottedPath: string,
  value: unknown,
) {
  const parts = dottedPath.split(".");
  let curr: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!isPlainObject(curr[part])) {
      curr[part] = {};
    }
    curr = curr[part] as Record<string, unknown>;
  }
  curr[parts[parts.length - 1]] = value;
}

function extractWrites(
  data: Record<string, unknown>,
  options: { isUpdate?: boolean; isMerge?: boolean },
): {
  fields: Record<string, RestValue>;
  updateMaskPaths: string[];
  transforms: FieldTransform[];
} {
  const cleanObj: Record<string, unknown> = {};
  const updateMaskPaths: string[] = [];
  const transforms: FieldTransform[] = [];

  function walk(obj: Record<string, unknown>, prefix: string) {
    for (const [key, val] of Object.entries(obj)) {
      if (val === undefined) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      if (val instanceof FieldValue) {
        const s = val._sentinel;
        if (s.kind === "delete") {
          updateMaskPaths.push(path);
        } else if (s.kind === "serverTimestamp") {
          transforms.push({ fieldPath: path, setToServerValue: "REQUEST_TIME" });
        } else if (s.kind === "increment") {
          transforms.push({ fieldPath: path, increment: encodeValue(s.operand) });
        } else if (s.kind === "arrayUnion") {
          transforms.push({
            fieldPath: path,
            appendMissingElements: { values: s.elements.map(encodeValue) },
          });
        } else if (s.kind === "arrayRemove") {
          transforms.push({
            fieldPath: path,
            removeAllFromArray: { values: s.elements.map(encodeValue) },
          });
        }
        continue;
      }

      if (isPlainObject(val) && Object.keys(val).length > 0 && !options.isUpdate) {
        // For set(merge), recurse into nested plain objects so sibling fields aren't clobbered;
        // for plain set, we can still walk or encode directly.
        if (options.isMerge) {
          walk(val, path);
        } else {
          // Check if any nested FieldValue exists inside val
          if (hasFieldValue(val)) {
            walk(val, path);
          } else {
            setNestedField(cleanObj, path, val);
            updateMaskPaths.push(path);
          }
        }
      } else {
        setNestedField(cleanObj, path, val);
        updateMaskPaths.push(path);
      }
    }
  }

  walk(data, "");

  const encoded = encodeValue(cleanObj) as { mapValue: { fields?: Record<string, RestValue> } };
  return {
    fields: encoded.mapValue.fields ?? {},
    updateMaskPaths,
    transforms,
  };
}

function hasFieldValue(obj: unknown): boolean {
  if (obj instanceof FieldValue) return true;
  if (Array.isArray(obj)) return obj.some(hasFieldValue);
  if (isPlainObject(obj)) return Object.values(obj).some(hasFieldValue);
  return false;
}

/* ---------- Path helpers ---------- */
function dbRoot(): string {
  return `projects/${getFirebaseProjectId()}/databases/(default)/documents`;
}

function fullDocName(docPath: string): string {
  const clean = docPath.replace(/^\/+|\/+$/g, "");
  return `${dbRoot()}/${clean}`;
}

function relativeDocPath(resourceName: string): string {
  const marker = "/documents/";
  const idx = resourceName.indexOf(marker);
  return idx >= 0 ? resourceName.slice(idx + marker.length) : resourceName;
}

function randomAutoId(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 20; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

/* ---------- Snapshots ---------- */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentData = Record<string, any>;

export class DocumentSnapshot<T = DocumentData> {
  readonly id: string;
  readonly ref: DocumentReference;
  readonly exists: boolean;
  private readonly _data: T | undefined;

  constructor(ref: DocumentReference, exists: boolean, data?: T) {
    this.id = ref.id;
    this.ref = ref;
    this.exists = exists;
    this._data = data;
  }

  data(): T | undefined {
    return this._data;
  }

  get(fieldPath: string | FieldPath): unknown {
    if (!this._data) return undefined;
    const path = fieldPath instanceof FieldPath ? fieldPath.toString() : fieldPath;
    if (path === "__name__") return this.id;
    let curr: unknown = this._data;
    for (const seg of path.split(".")) {
      if (!curr || typeof curr !== "object") return undefined;
      curr = (curr as Record<string, unknown>)[seg];
    }
    return curr;
  }
}

export class QueryDocumentSnapshot<T = DocumentData> extends DocumentSnapshot<T> {
  constructor(ref: DocumentReference, data: T) {
    super(ref, true, data);
  }
  override data(): T {
    return super.data() as T;
  }
}

export class QuerySnapshot<T = DocumentData> {
  readonly docs: QueryDocumentSnapshot<T>[];
  readonly empty: boolean;
  readonly size: number;

  constructor(docs: QueryDocumentSnapshot<T>[]) {
    this.docs = docs;
    this.empty = docs.length === 0;
    this.size = docs.length;
  }
}

/* ---------- References ---------- */
export class DocumentReference {
  readonly path: string;
  readonly id: string;

  constructor(path: string) {
    this.path = path.replace(/^\/+|\/+$/g, "");
    const parts = this.path.split("/");
    this.id = parts[parts.length - 1];
  }

  get parent(): CollectionReference {
    const parts = this.path.split("/");
    parts.pop();
    return new CollectionReference(parts.join("/"));
  }

  collection(subcollectionPath: string): CollectionReference {
    return new CollectionReference(`${this.path}/${subcollectionPath.replace(/^\/+|\/+$/g, "")}`);
  }

  async listCollections(): Promise<CollectionReference[]> {
    const data = await firestoreFetch<{ collectionIds?: string[] }>(
      `${fullDocName(this.path)}:listCollectionIds`,
      {
        method: "POST",
        body: JSON.stringify({ pageSize: 100 }),
      },
    );
    return (data.collectionIds ?? []).map((id) => this.collection(id));
  }

  async get(): Promise<DocumentSnapshot> {
    const token = await getGoogleAccessToken();
    const res = await fetch(`${FIRESTORE_BASE}/${fullDocName(this.path)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) {
      return new DocumentSnapshot<DocumentData>(this, false, undefined);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new FirestoreRestError(`Firestore get failed (${res.status}): ${text}`, "UNKNOWN", res.status);
    }
    const doc = (await res.json()) as RestDocument;
    return new DocumentSnapshot(this, true, decodeFields(doc.fields ?? {}));
  }

  async set(data: Record<string, unknown>, options?: { merge?: boolean }): Promise<void> {
    const batch = new WriteBatch();
    batch.set(this, data, options);
    await batch.commit();
  }

  async update(data: Record<string, unknown>): Promise<void> {
    const batch = new WriteBatch();
    batch.update(this, data);
    await batch.commit();
  }

  async delete(): Promise<void> {
    const batch = new WriteBatch();
    batch.delete(this);
    await batch.commit();
  }

  onSnapshot(
    onNext: (snapshot: DocumentSnapshot) => void,
    onError?: (error: Error) => void,
  ): () => void {
    let active = true;
    let lastJson = "";

    const poll = async () => {
      if (!active) return;
      try {
        const snap = await this.get();
        if (!active) return;
        const json = JSON.stringify(snap.data() ?? null);
        if (json !== lastJson) {
          lastJson = json;
          onNext(snap);
        }
      } catch (err) {
        if (active && onError) {
          onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 5000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }
}

type WhereFilterOp =
  | "<"
  | "<="
  | "=="
  | "!="
  | ">="
  | ">"
  | "array-contains"
  | "in"
  | "not-in"
  | "array-contains-any";

type WhereFilter = {
  field: string;
  op: WhereFilterOp;
  value: unknown;
};

type OrderClause = {
  field: string;
  direction: "ASCENDING" | "DESCENDING";
};

const OP_MAP: Record<string, string> = {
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

export class Query {
  protected readonly collectionPath: string;
  protected readonly allDescendants: boolean;
  protected readonly filters: WhereFilter[];
  protected readonly orders: OrderClause[];
  protected readonly limitVal?: number;
  protected readonly startAfterValues?: unknown[];
  protected readonly selectFields?: string[];

  constructor(opts: {
    collectionPath: string;
    allDescendants?: boolean;
    filters?: WhereFilter[];
    orders?: OrderClause[];
    limitVal?: number;
    startAfterValues?: unknown[];
    selectFields?: string[];
  }) {
    this.collectionPath = opts.collectionPath;
    this.allDescendants = opts.allDescendants ?? false;
    this.filters = opts.filters ?? [];
    this.orders = opts.orders ?? [];
    this.limitVal = opts.limitVal;
    this.startAfterValues = opts.startAfterValues;
    this.selectFields = opts.selectFields;
  }

  where(
    fieldPath: string | FieldPath,
    opStr: WhereFilterOp,
    value: unknown,
  ): Query {
    const field = fieldPath instanceof FieldPath ? fieldPath.toString() : fieldPath;
    return new Query({
      collectionPath: this.collectionPath,
      allDescendants: this.allDescendants,
      filters: [...this.filters, { field, op: opStr, value }],
      orders: this.orders,
      limitVal: this.limitVal,
      startAfterValues: this.startAfterValues,
      selectFields: this.selectFields,
    });
  }

  orderBy(fieldPath: string | FieldPath, directionStr: "asc" | "desc" = "asc"): Query {
    const field = fieldPath instanceof FieldPath ? fieldPath.toString() : fieldPath;
    return new Query({
      collectionPath: this.collectionPath,
      allDescendants: this.allDescendants,
      filters: this.filters,
      orders: [
        ...this.orders,
        { field, direction: directionStr === "desc" ? "DESCENDING" : "ASCENDING" },
      ],
      limitVal: this.limitVal,
      startAfterValues: this.startAfterValues,
      selectFields: this.selectFields,
    });
  }

  limit(n: number): Query {
    return new Query({
      collectionPath: this.collectionPath,
      allDescendants: this.allDescendants,
      filters: this.filters,
      orders: this.orders,
      limitVal: n,
      startAfterValues: this.startAfterValues,
      selectFields: this.selectFields,
    });
  }

  startAfter(...fieldValues: unknown[]): Query {
    return new Query({
      collectionPath: this.collectionPath,
      allDescendants: this.allDescendants,
      filters: this.filters,
      orders: this.orders,
      limitVal: this.limitVal,
      startAfterValues: fieldValues,
      selectFields: this.selectFields,
    });
  }

  select(...fields: (string | FieldPath)[]): Query {
    const mapped = fields.map((f) => (f instanceof FieldPath ? f.toString() : f));
    return new Query({
      collectionPath: this.collectionPath,
      allDescendants: this.allDescendants,
      filters: this.filters,
      orders: this.orders,
      limitVal: this.limitVal,
      startAfterValues: this.startAfterValues,
      selectFields: mapped,
    });
  }

  count(): { get(): Promise<{ data(): { count: number } }> } {
    return {
      get: async () => {
        const { parentPath, structuredQuery } = this.buildStructuredQuery();
        const rows = await firestoreFetch<Array<{ result?: { aggregateFields?: { count?: { integerValue?: string } } } }>>(
          `${parentPath}:runAggregationQuery`,
          {
            method: "POST",
            body: JSON.stringify({
              structuredAggregationQuery: {
                structuredQuery,
                aggregations: [{ alias: "count", count: {} }],
              },
            }),
          },
        );
        const countStr = rows[0]?.result?.aggregateFields?.count?.integerValue ?? "0";
        const count = Number(countStr);
        return { data: () => ({ count }) };
      },
    };
  }

  private encodeFilterValue(field: string, value: unknown): RestValue {
    if (field === "__name__" && typeof value === "string") {
      const resource = value.includes("/documents/")
        ? value
        : `${dbRoot()}/${this.collectionPath}/${value}`;
      return { referenceValue: resource };
    }
    return encodeValue(value);
  }

  private buildStructuredQuery(): {
    parentPath: string;
    structuredQuery: Record<string, unknown>;
  } {
    const cleanCol = this.collectionPath.replace(/^\/+|\/+$/g, "");
    const lastSlash = cleanCol.lastIndexOf("/");
    const collectionId = lastSlash >= 0 ? cleanCol.slice(lastSlash + 1) : cleanCol;
    const parentRel = lastSlash >= 0 ? cleanCol.slice(0, lastSlash) : "";
    const parentPath = parentRel ? `${dbRoot()}/${parentRel}` : dbRoot();

    const structuredQuery: Record<string, unknown> = {
      from: [
        {
          collectionId,
          ...(this.allDescendants ? { allDescendants: true } : {}),
        },
      ],
    };

    if (this.selectFields) {
      structuredQuery.select = {
        fields: this.selectFields.map((f) => ({ fieldPath: f })),
      };
    }

    if (this.filters.length > 0) {
      const restFilters = this.filters.map((f) => {
        const op = OP_MAP[f.op] ?? "EQUAL";
        let val: RestValue;
        if ((f.op === "in" || f.op === "not-in" || f.op === "array-contains-any") && Array.isArray(f.value)) {
          val = {
            arrayValue: {
              values: f.value.map((item) => this.encodeFilterValue(f.field, item)),
            },
          };
        } else {
          val = this.encodeFilterValue(f.field, f.value);
        }
        return {
          fieldFilter: {
            field: { fieldPath: f.field },
            op,
            value: val,
          },
        };
      });

      structuredQuery.where =
        restFilters.length === 1
          ? restFilters[0]
          : { compositeFilter: { op: "AND", filters: restFilters } };
    }

    if (this.orders.length > 0) {
      structuredQuery.orderBy = this.orders.map((o) => ({
        field: { fieldPath: o.field },
        direction: o.direction,
      }));
    }

    if (this.startAfterValues && this.startAfterValues.length > 0) {
      structuredQuery.startAt = {
        values: this.startAfterValues.map((val, idx) => {
          const orderField = this.orders[idx]?.field ?? "";
          return this.encodeFilterValue(orderField, val);
        }),
        before: false,
      };
    }

    if (this.limitVal !== undefined) {
      structuredQuery.limit = this.limitVal;
    }

    return { parentPath, structuredQuery };
  }

  async get(transactionId?: string): Promise<QuerySnapshot> {
    // Handle empty `in` / `array-contains-any` arrays gracefully
    for (const f of this.filters) {
      if ((f.op === "in" || f.op === "array-contains-any") && Array.isArray(f.value) && f.value.length === 0) {
        return new QuerySnapshot([]);
      }
    }

    const { parentPath, structuredQuery } = this.buildStructuredQuery();
    const rows = await firestoreFetch<Array<{ document?: RestDocument }>>(
      `${parentPath}:runQuery`,
      {
        method: "POST",
        body: JSON.stringify({
          structuredQuery,
          ...(transactionId ? { transaction: transactionId } : {}),
        }),
      },
    );

    const docs: QueryDocumentSnapshot[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      const ref = new DocumentReference(relativeDocPath(row.document.name));
      docs.push(new QueryDocumentSnapshot(ref, decodeFields(row.document.fields ?? {})));
    }
    return new QuerySnapshot(docs);
  }
}

export class CollectionReference extends Query {
  readonly id: string;
  readonly path: string;

  constructor(path: string) {
    const clean = path.replace(/^\/+|\/+$/g, "");
    super({ collectionPath: clean });
    this.path = clean;
    const parts = clean.split("/");
    this.id = parts[parts.length - 1];
  }

  get parent(): DocumentReference | null {
    const parts = this.path.split("/");
    if (parts.length <= 1) return null;
    parts.pop();
    return new DocumentReference(parts.join("/"));
  }

  doc(documentPath?: string): DocumentReference {
    const id = documentPath ? documentPath.replace(/^\/+|\/+$/g, "") : randomAutoId();
    return new DocumentReference(`${this.path}/${id}`);
  }

  async add(data: Record<string, unknown>): Promise<DocumentReference> {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

/* ---------- WriteBatch & Transaction ---------- */
type RestWrite = Record<string, unknown>;

export class WriteBatch {
  private readonly writes: RestWrite[] = [];

  set(
    ref: DocumentReference,
    data: Record<string, unknown>,
    options?: { merge?: boolean },
  ): WriteBatch {
    const isMerge = Boolean(options?.merge);
    const { fields, updateMaskPaths, transforms } = extractWrites(data, { isMerge });
    const name = fullDocName(ref.path);

    const write: RestWrite = {
      update: { name, fields },
      ...(isMerge ? { updateMask: { fieldPaths: updateMaskPaths } } : {}),
      ...(transforms.length > 0 ? { updateTransforms: transforms } : {}),
    };
    this.writes.push(write);
    return this;
  }

  update(ref: DocumentReference, data: Record<string, unknown>): WriteBatch {
    const { fields, updateMaskPaths, transforms } = extractWrites(data, { isUpdate: true });
    const name = fullDocName(ref.path);

    this.writes.push({
      update: { name, fields },
      updateMask: { fieldPaths: updateMaskPaths },
      currentDocument: { exists: true },
      ...(transforms.length > 0 ? { updateTransforms: transforms } : {}),
    });
    return this;
  }

  delete(ref: DocumentReference): WriteBatch {
    this.writes.push({ delete: fullDocName(ref.path) });
    return this;
  }

  getWrites(): RestWrite[] {
    return this.writes;
  }

  async commit(transactionId?: string): Promise<void> {
    if (this.writes.length === 0 && !transactionId) return;
    await firestoreFetch(`${dbRoot()}:commit`, {
      method: "POST",
      body: JSON.stringify({
        writes: this.writes,
        ...(transactionId ? { transaction: transactionId } : {}),
      }),
    });
  }
}

export class Transaction {
  private readonly transactionId: string;
  private readonly batch = new WriteBatch();

  constructor(transactionId: string) {
    this.transactionId = transactionId;
  }

  async get(refOrQuery: DocumentReference): Promise<DocumentSnapshot>;
  async get(refOrQuery: Query): Promise<QuerySnapshot>;
  async get(refOrQuery: DocumentReference | Query): Promise<DocumentSnapshot | QuerySnapshot> {
    if (refOrQuery instanceof Query) {
      return refOrQuery.get(this.transactionId);
    }
    const snaps = await batchGetDocs([refOrQuery], this.transactionId);
    return snaps[0];
  }

  set(
    ref: DocumentReference,
    data: Record<string, unknown>,
    options?: { merge?: boolean },
  ): Transaction {
    this.batch.set(ref, data, options);
    return this;
  }

  update(ref: DocumentReference, data: Record<string, unknown>): Transaction {
    this.batch.update(ref, data);
    return this;
  }

  delete(ref: DocumentReference): Transaction {
    this.batch.delete(ref);
    return this;
  }

  async _commit(): Promise<void> {
    await this.batch.commit(this.transactionId);
  }
}

async function batchGetDocs(
  refs: DocumentReference[],
  transactionId?: string,
): Promise<DocumentSnapshot[]> {
  if (refs.length === 0) return [];
  const docNames = refs.map((r) => fullDocName(r.path));
  const res = await fetch(`${FIRESTORE_BASE}/${dbRoot()}:batchGet`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await getGoogleAccessToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      documents: docNames,
      ...(transactionId ? { transaction: transactionId } : {}),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new FirestoreRestError(`Firestore batchGet failed (${res.status}): ${text}`, "UNKNOWN", res.status);
  }

  const rows = (await res.json()) as Array<{
    found?: RestDocument;
    missing?: string;
  }>;

  const byName = new Map<string, DocumentSnapshot>();
  for (const row of rows) {
    if (row.found) {
      const ref = new DocumentReference(relativeDocPath(row.found.name));
      byName.set(row.found.name, new DocumentSnapshot(ref, true, decodeFields(row.found.fields ?? {})));
    } else if (row.missing) {
      const ref = new DocumentReference(relativeDocPath(row.missing));
      byName.set(row.missing, new DocumentSnapshot<DocumentData>(ref, false, undefined));
    }
  }

  return refs.map((r) => byName.get(fullDocName(r.path)) ?? new DocumentSnapshot<DocumentData>(r, false, undefined));
}

/* ---------- Database entry point ---------- */
export const firestoreRestDb = {
  collection(collectionPath: string): CollectionReference {
    return new CollectionReference(collectionPath);
  },

  doc(documentPath: string): DocumentReference {
    return new DocumentReference(documentPath);
  },

  collectionGroup(collectionId: string): Query {
    return new Query({ collectionPath: collectionId, allDescendants: true });
  },

  async getAll(...refs: DocumentReference[]): Promise<DocumentSnapshot[]> {
    return batchGetDocs(refs);
  },

  async listCollections(): Promise<CollectionReference[]> {
    const data = await firestoreFetch<{ collectionIds?: string[] }>(
      `${dbRoot()}:listCollectionIds`,
      {
        method: "POST",
        body: JSON.stringify({ pageSize: 100 }),
      },
    );
    return (data.collectionIds ?? []).map((id) => new CollectionReference(id));
  },

  batch(): WriteBatch {
    return new WriteBatch();
  },

  async runTransaction<T>(
    updateFunction: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const begin = await firestoreFetch<{ transaction: string }>(
        `${dbRoot()}:beginTransaction`,
        {
          method: "POST",
          body: JSON.stringify({ options: { readWrite: {} } }),
        },
      );
      const tx = new Transaction(begin.transaction);
      try {
        const result = await updateFunction(tx);
        await tx._commit();
        return result;
      } catch (err) {
        await firestoreFetch(`${dbRoot()}:rollback`, {
          method: "POST",
          body: JSON.stringify({ transaction: begin.transaction }),
        }).catch(() => {});

        const isAborted =
          err instanceof FirestoreRestError &&
          (err.code === 10 || err.status === "ABORTED");
        if (isAborted && attempt < maxAttempts) {
          continue;
        }
        throw err;
      }
    }
    throw new Error("Transaction failed after maximum retry attempts");
  },
};
