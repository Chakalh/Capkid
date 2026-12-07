import type { ChildAccount, OAuthProvider, ParentRole, ProfileId, UserProfile } from '../types/capkid';
import { WebAuthnBiometricService } from './WebAuthnBiometricService.ts';

export const MAX_PARENT_PIN_ATTEMPTS = 5;

export interface AuthVerificationResult {
  success: boolean;
  reason?: string;
  lockedOut?: boolean;
  attemptsRemaining?: number;
}

export const AuthService = {
  isParentProfile(profileId: ProfileId | null): profileId is ParentRole {
    return profileId === 'maman' || profileId === 'papa';
  },

  requiresFirstTimeOAuth(profileId: ProfileId, parents: Record<ParentRole, UserProfile>): boolean {
    if (!this.isParentProfile(profileId)) return false;
    return !parents[profileId].firstLoginDone;
  },

  buildPersonalFamilyId(uid: string): string {
    const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'parent';
    return `famille-${cleanUid}`;
  },

  validatePinFormat(pin: string): boolean {
    return /^\d{4}$/.test(pin.trim());
  },

  verifyPin(
    profileId: ProfileId,
    enteredPin: string,
    parents: Record<ParentRole, UserProfile>,
    kids: ChildAccount[],
  ): AuthVerificationResult {
    if (this.isParentProfile(profileId)) {
      const parent = parents[profileId];
      if (parent.pinLockedOut || parent.failedPinAttempts >= MAX_PARENT_PIN_ATTEMPTS) {
        return {
          success: false,
          lockedOut: true,
          attemptsRemaining: 0,
          reason: 'Profil verrouillé après 5 essais. Vérification Google ou Apple requise.',
        };
      }

      if (!this.validatePinFormat(enteredPin)) {
        return { success: false, reason: 'Le code PIN doit contenir exactement 4 chiffres.' };
      }

      if (parent.pin === enteredPin) {
        return { success: true, attemptsRemaining: MAX_PARENT_PIN_ATTEMPTS };
      }

      const nextAttempts = parent.failedPinAttempts + 1;
      const lockedOut = nextAttempts >= MAX_PARENT_PIN_ATTEMPTS;
      const remaining = Math.max(0, MAX_PARENT_PIN_ATTEMPTS - nextAttempts);
      return {
        success: false,
        lockedOut,
        attemptsRemaining: remaining,
        reason: lockedOut
          ? '5 essais incorrects : vérification d’identité OAuth requise.'
          : `Code PIN incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`,
      };
    }

    if (!this.validatePinFormat(enteredPin)) {
      return { success: false, reason: 'Le code PIN doit contenir exactement 4 chiffres.' };
    }

    const child = kids.find((k) => k.id === profileId);
    if (!child) {
      return { success: false, reason: 'Profil enfant introuvable.' };
    }
    return child.pin === enteredPin
      ? { success: true }
      : { success: false, reason: 'Code PIN enfant incorrect.' };
  },

  applyFailedPinAttempt(profile: UserProfile): UserProfile {
    const nextAttempts = Math.min(MAX_PARENT_PIN_ATTEMPTS, (profile.failedPinAttempts ?? 0) + 1);
    return {
      ...profile,
      failedPinAttempts: nextAttempts,
      pinLockedOut: nextAttempts >= MAX_PARENT_PIN_ATTEMPTS,
    };
  },

  resetPinLockout(profile: UserProfile): UserProfile {
    return {
      ...profile,
      failedPinAttempts: 0,
      pinLockedOut: false,
    };
  },

  verifyOAuthIdentityMatch(
    profile: UserProfile,
    authenticatedUid: string,
    authenticatedEmail: string,
  ): boolean {
    if (!profile.firebaseUid && !profile.oauthEmail) return true;
    if (profile.firebaseUid && profile.firebaseUid === authenticatedUid) return true;
    if (
      profile.oauthEmail &&
      authenticatedEmail &&
      profile.oauthEmail.toLowerCase() === authenticatedEmail.toLowerCase()
    ) {
      return true;
    }
    return false;
  },

  completeOAuthLink(
    profile: UserProfile,
    provider: OAuthProvider,
    meta?: { uid?: string; email?: string; displayName?: string },
  ): UserProfile {
    return {
      ...profile,
      firstLoginDone: true,
      oauthProvider: provider,
      firebaseUid: meta?.uid ?? profile.firebaseUid,
      oauthEmail: meta?.email ?? profile.oauthEmail,
      oauthDisplayName: meta?.displayName ?? profile.oauthDisplayName,
      failedPinAttempts: 0,
      pinLockedOut: false,
    };
  },

  async enrollDeviceBiometric(
    profile: UserProfile,
  ): Promise<{ success: boolean; updatedProfile?: UserProfile; reason?: string }> {
    const res = await WebAuthnBiometricService.registerDeviceBiometric(profile.id, profile.name);
    if (!res.success || !res.credentialId) {
      return {
        success: false,
        reason: res.reason || 'Impossible d’associer la biométrie de cet appareil.',
      };
    }
    return {
      success: true,
      updatedProfile: {
        ...profile,
        biometricEnabled: true,
        webAuthnCredentialId: res.credentialId,
        biometricDeviceLabel: res.deviceLabel,
      },
      reason: `Biométrie reliée (${res.deviceLabel})`,
    };
  },

  async verifyBiometric(
    profile: UserProfile,
    method: 'Face ID' | 'Touch ID / Empreinte',
  ): Promise<AuthVerificationResult> {
    if (profile.pinLockedOut || profile.failedPinAttempts >= MAX_PARENT_PIN_ATTEMPTS) {
      return {
        success: false,
        lockedOut: true,
        reason: 'Biométrie bloquée après 5 échecs PIN. Vérification OAuth requise.',
      };
    }
    if (!profile.biometricEnabled) {
      return { success: false, reason: 'Biométrie désactivée pour ce profil.' };
    }
    if (!profile.webAuthnCredentialId) {
      return {
        success: false,
        reason:
          'Empreinte / reconnaissance faciale non reliée à cet appareil. Connectez-vous par PIN puis associez cet appareil dans Paramètres → Général.',
      };
    }

    const authResult = await WebAuthnBiometricService.authenticateWithDeviceBiometric(
      profile.webAuthnCredentialId,
      method,
    );
    return {
      success: authResult.success,
      reason: authResult.reason,
    };
  },
};
