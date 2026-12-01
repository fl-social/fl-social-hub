import "server-only";
import { Firestore } from "@google-cloud/firestore";
import { ExternalAccountClient } from "google-auth-library";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import type { Collection, Store } from "./index";

/**
 * Keyless Google credentials on Vercel (Workload Identity Federation): Vercel issues a short-lived
 * OIDC token, Google exchanges it for access as the app's service account. No key files anywhere.
 * Elsewhere (local gcloud, Cloud Run) the library uses application default credentials.
 */
function vercelAuthClient() {
  const project = process.env.GCP_PROJECT_NUMBER!;
  const pool = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID!;
  const provider = process.env.GCP_WORKLOAD_IDENTITY_PROVIDER_ID!;
  const sa = process.env.GCP_SERVICE_ACCOUNT_EMAIL!;
  const client = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: `//iam.googleapis.com/projects/${project}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${sa}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
  });
  if (!client) throw new Error("Could not create Google credentials from the Vercel OIDC settings.");
  client.scopes = ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/datastore"];
  return client;
}

export class FirestoreStore implements Store {
  private fs: Firestore;
  constructor() {
    const onVercel = !!process.env.GCP_WORKLOAD_IDENTITY_PROVIDER_ID;
    this.fs = new Firestore({
      projectId: process.env.GOOGLE_CLOUD_PROJECT,
      ignoreUndefinedProperties: true,
      // Note: preferRest breaks on integer fields (toProto3JSON error), so use the default gRPC transport.
      ...(onVercel ? { authClient: vercelAuthClient() } : {}),
    });
  }
  async get<T>(col: Collection, id: string) {
    const snap = await this.fs.collection(col).doc(id).get();
    return snap.exists ? (snap.data() as T) : null;
  }
  async list<T>(col: Collection) {
    const snap = await this.fs.collection(col).get();
    return snap.docs.map((d) => d.data() as T);
  }
  async put<T extends object>(col: Collection, id: string, data: T) {
    await this.fs.collection(col).doc(id).set(data);
  }
  async remove(col: Collection, id: string) {
    await this.fs.collection(col).doc(id).delete();
  }
  async increment(col: Collection, id: string, fields: Record<string, number>) {
    const { FieldValue } = await import("@google-cloud/firestore");
    await this.fs.collection(col).doc(id).set(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, FieldValue.increment(v)])), { merge: true });
  }
  /** Every document with its id (for copying data elsewhere). */
  async listWithIds(col: Collection) {
    const snap = await this.fs.collection(col).get();
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  }
  async query<T>(col: Collection, q: { where?: [string, string]; newest?: { field: string; limit: number } }) {
    let ref: FirebaseFirestore.Query = this.fs.collection(col);
    if (q.where) ref = ref.where(q.where[0], "==", q.where[1]);
    else if (q.newest) ref = ref.orderBy(q.newest.field, "desc").limit(q.newest.limit);
    const snap = await ref.get();
    return snap.docs.map((d) => d.data() as T);
  }
  async create<T extends object>(col: Collection, id: string, data: T) {
    try {
      await this.fs.collection(col).doc(id).create(data);
      return true;
    } catch (e) {
      if ((e as { code?: number }).code === 6) return false; // ALREADY_EXISTS
      throw e;
    }
  }
}
