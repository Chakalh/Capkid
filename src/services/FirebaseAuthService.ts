import {
  GoogleAuthProvider,
  OAuthProvider as FirebaseOAuthProvider,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import type { OAuthProvider, ParentRole } from '../types/capkid';
import { AuthService } from './AuthService';
import { auth, db, firebaseProjectId, handleFirestoreError, OperationType } from './firebase';

export interface FederatedAuthResult {
  uid: string;
  email: string;
  displayName: string;
  provider: OAuthProvider;
  familyId: string;
}

export function buildPersonalFamilyId(uid: string): string {
  return AuthService.buildPersonalFamilyId(uid);
}

function mapFirebaseAuthError(error: unknown, provider: OAuthProvider): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return `Connexion ${provider} annulée (fenêtre fermée).`;
    case 'auth/cancelled-popup-request':
      return 'Une autre fenêtre de connexion est déjà ouverte.';
    case 'auth/popup-blocked':
      return 'La fenêtre popup a été bloquée par votre navigateur. Autorisez les popups pour CapKid.';
    case 'auth/operation-not-allowed':
      return provider === 'Apple'
        ? `Le fournisseur Apple n'est pas encore activé dans Firebase Console (projet ${firebaseProjectId} → Authentication → Sign-in method → Apple).`
        : `Le fournisseur Google n'est pas activé dans Firebase Console (projet ${firebaseProjectId}).`;
    case 'auth/unauthorized-domain':
      return `Domaine non autorisé dans Firebase Auth (${window.location.hostname}). Ajoutez-le dans Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/account-exists-with-different-credential':
      return 'Cet e-mail est déjà lié à un autre fournisseur de connexion.';
    default:
      return error instanceof Error
        ? error.message
        : `Échec de l'authentification ${provider}.`;
  }
}

async function persistParentLinkInFirestore(
  credential: UserCredential,
  role: ParentRole,
  providerId: 'google.com' | 'apple.com',
  requestedFamilyId: string,
): Promise<FederatedAuthResult> {
  if (!db) {
    throw new Error('Configuration Firebase manquante (VITE_FIREBASE_* ou firebase-applet-config.json).');
  }
  const user = credential.user;
  const email = user.email || `${user.uid}@privaterelay.appleid.com`;
  const displayName = user.displayName || (role === 'maman' ? 'Maman' : 'Papa');
  const docPath = `users/${user.uid}`;
  const userDocRef = doc(db, 'users', user.uid);

  let existingRemoteFamilyId: string | undefined;
  try {
    const existingSnap = await getDoc(userDocRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as { familyId?: string };
      if (data.familyId && data.familyId !== 'famille-capkid-demo') {
        existingRemoteFamilyId = data.familyId;
      }
    }
  } catch {
    // Ignore read check and fall back to deterministic personal familyId
  }

  const sanitizedRequested = requestedFamilyId.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const cleanFamilyId =
    sanitizedRequested && sanitizedRequested !== 'famille-capkid-demo'
      ? sanitizedRequested.slice(0, 128)
      : existingRemoteFamilyId || buildPersonalFamilyId(user.uid);

  try {
    await setDoc(
      userDocRef,
      {
        uid: user.uid,
        role,
        provider: providerId,
        displayName: displayName.slice(0, 80),
        email: email.slice(0, 160),
        familyId: cleanFamilyId,
        linkedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch (err) {
    if (user.emailVerified) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }

  return {
    uid: user.uid,
    email,
    displayName,
    provider: providerId === 'google.com' ? 'Google' : 'Apple',
    familyId: cleanFamilyId,
  };
}

export const FirebaseAuthService = {
  async signInParentWithGoogle(role: ParentRole, familyId = 'famille-capkid-demo'): Promise<FederatedAuthResult> {
    if (!auth) {
      throw new Error('Configuration Firebase manquante (VITE_FIREBASE_* ou firebase-applet-config.json).');
    }
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const credential = await signInWithPopup(auth, provider);
      return await persistParentLinkInFirestore(credential, role, 'google.com', familyId);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err, 'Google'));
    }
  },

  async signInParentWithApple(role: ParentRole, familyId = 'famille-capkid-demo'): Promise<FederatedAuthResult> {
    if (!auth) {
      throw new Error('Configuration Firebase manquante (VITE_FIREBASE_* ou firebase-applet-config.json).');
    }
    const provider = new FirebaseOAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    provider.setCustomParameters({ locale: 'fr' });

    try {
      const credential = await signInWithPopup(auth, provider);
      return await persistParentLinkInFirestore(credential, role, 'apple.com', familyId);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err, 'Apple'));
    }
  },

  async signOutSession(): Promise<void> {
    if (!auth) return;
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out errors
    }
  },
};
