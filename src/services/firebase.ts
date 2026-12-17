import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
}

const configModules =
  typeof import.meta.glob === 'function'
    ? import.meta.glob<{ default?: Partial<FirebaseAppletConfig> } & Partial<FirebaseAppletConfig>>(
        '/firebase-applet-config.json',
        { eager: true },
      )
    : {};

const fileConfigRaw = Object.values(configModules)[0];
const fileConfig: Partial<FirebaseAppletConfig> = fileConfigRaw?.default ?? fileConfigRaw ?? {};
const viteEnv = (
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {}
) as Record<string, string | undefined>;

const firebaseConfig: FirebaseAppletConfig = {
  projectId: (viteEnv.VITE_FIREBASE_PROJECT_ID || fileConfig.projectId || '').trim(),
  appId: (viteEnv.VITE_FIREBASE_APP_ID || fileConfig.appId || '').trim(),
  apiKey: (viteEnv.VITE_FIREBASE_API_KEY || fileConfig.apiKey || '').trim(),
  authDomain: (viteEnv.VITE_FIREBASE_AUTH_DOMAIN || fileConfig.authDomain || '').trim(),
  firestoreDatabaseId: (viteEnv.VITE_FIREBASE_DATABASE_ID || fileConfig.firestoreDatabaseId || '').trim(),
  storageBucket: (viteEnv.VITE_FIREBASE_STORAGE_BUCKET || fileConfig.storageBucket || '').trim(),
  messagingSenderId: (viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId || '').trim(),
  measurementId: (viteEnv.VITE_FIREBASE_MEASUREMENT_ID || fileConfig.measurementId || '').trim(),
  oAuthClientId: (viteEnv.VITE_FIREBASE_OAUTH_CLIENT_ID || fileConfig.oAuthClientId || '').trim(),
  recaptchaSiteKey: (viteEnv.VITE_FIREBASE_RECAPTCHA_SITE_KEY || fileConfig.recaptchaSiteKey || '').trim(),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  authInstance = getAuth(app);
}

export const db: Firestore | null = dbInstance;
export const auth: Auth | null = authInstance;
export const firebaseProjectId = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (!db || typeof window === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase Firestore semble hors ligne. Vérifiez votre configuration Firebase.');
    }
  }
}

void testConnection();
