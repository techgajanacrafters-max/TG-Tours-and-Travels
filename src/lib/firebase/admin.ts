import "server-only";
import { authRest } from "./auth-rest";
import {
  CollectionReference,
  DocumentReference,
  DocumentSnapshot,
  FieldPath,
  FieldValue,
  firestoreRestDb,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  Timestamp,
  Transaction,
  WriteBatch,
} from "./firestore-rest";

export const adminAuth = authRest;
export const adminDb = firestoreRestDb;
export {
  CollectionReference,
  DocumentReference,
  DocumentSnapshot,
  FieldPath,
  FieldValue,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  Timestamp,
  Transaction,
  WriteBatch,
};
