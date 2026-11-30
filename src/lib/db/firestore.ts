import "server-only";
import { getApps, initializeApp, applicationDefault, type Credential } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { ExternalAccountClient } from "google-auth-library";
import { getVercelOidcToken } from "@vercel/functions/oidc";
import type { Collection, Store } from "./index";

/**
 * Keyless Google credentials on Vercel (Workload Identity Federation): Vercel issues a short-lived
 * OIDC token for each request, Google exchanges it for access as the app's service account.
 * No key files are stored anywhere. Elsewhere (local gcloud, Cloud Run) we use default credentials.
 */
function vercelCredential(): Credential {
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
    scopes: ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/datastore"],
  });
  if (!client) throw new Error("Could not create Google credentials from Vercel OIDC settings.");
  return {
    async getAccessToken() {
      const { token } = await client.getAccessToken();
      if (!token) throw new Error("Google did not return an access token.");
      // google-auth-library caches and refreshes the token itself; report a conservative lifetime.
      return { access_token: token, expires_in: 600 };
    },
  };
}

export class FirestoreStore implements Store {
  private fs: Firestore;
  constructor() {
    const useVercel = !!process.env.GCP_WORKLOAD_IDENTITY_PROVIDER_ID;
    const app =
      getApps()[0] ??
      initializeApp({
        credential: useVercel ? vercelCredential() : applicationDefault(),
        projectId: process.env.GOOGLE_CLOUD_PROJECT,
      });
    this.fs = getFirestore(app);
    this.fs.settings({ ignoreUndefinedProperties: true, preferRest: true });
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
}
