import type { ChildAccount, OAuthProvider, ParentRole, ProfileId, UserProfile } from '../types/capkid';
import { generatePinSalt, hashPinSync, isWeakPin, verifyPinHashSync } from './PinCrypto';
import { WebAuthnBiometricService } from './WebAuthnBiometricService';

export const MAX_PARENT_PIN_ATTEMPTS = 5;
export const TEMP_LOCK_DURATION_MS = 5 * 60 * 1000;
export const HARD_LOCK_TOTAL_FAILURES = 10;

export interface AuthVerificationResult {
  success: boolean;
  reason?: string;
  tempLocked?: boolean;
  lockedOut?: boolean;
  retryAfterSec?: number;
  attemptsRemaining?: number;
}

function matchesStoredPin(enteredPin: string, record: { pinSalt?: string; pinHash?: string }): boolean {
  if (record.pinHash && record.pinSalt) {
    return verifyPinHashSync(enteredPin, record.pinSalt, record.pinHash);
  }
  return false;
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

  isWeakPin(pin: string): boolean {
    return isWeakPin(pin);
  },

  createHashedPinFields(pin: string): { pin: string; pinSalt: string; pinHash: string } {
    const clean = pin.trim();
    const pinSalt = generatePinSalt();
    const pinHash = hashPinSync(clean, pinSalt);
    return { pin: '', pinSalt, pinHash };
  },

  verifyPin(
    profileId: ProfileId,
    enteredPin: string,
    parents: Record<ParentRole, UserProfile>,
    kids: ChildAccount[],
    nowMs = Date.now(),
  ): AuthVerificationResult {
    if (this.isParentProfile(profileId)) {
      const parent = parents[profileId];
      const totalFailures = parent.totalFailedPinAttempts ?? parent.failedPinAttempts ?? 0;

      if (parent.pinLockedOut || totalFailures >= HARD_LOCK_TOTAL_FAILURES) {
        return {
          success: false,
          lockedOut: true,
          attemptsRemaining: 0,
          reason: 'Trop d’échecs : reconnexion complète Google ou Apple requise.',
        };
      }

      if (parent.tempLockedUntilMs && parent.tempLockedUntilMs > nowMs) {
        const retryAfterSec = Math.max(1, Math.ceil((parent.tempLockedUntilMs - nowMs) / 1000));
        return {
          success: false,
          tempLocked: true,
          retryAfterSec,
          attemptsRemaining: 0,
          reason: `Verrouillage temporaire actif (${Math.ceil(retryAfterSec / 60)} min). Réessayez plus tard.`,
        };
      }

      if (!this.validatePinFormat(enteredPin)) {
        return { success: false, reason: 'Le code PIN doit contenir exactement 4 chiffres.' };
      }

      if (matchesStoredPin(enteredPin, parent)) {
        return { success: true, attemptsRemaining: MAX_PARENT_PIN_ATTEMPTS };
      }

      const cooldownExpired = Boolean(parent.tempLockedUntilMs && parent.tempLockedUntilMs <= nowMs);
      const prevConsecutive = cooldownExpired ? 0 : parent.failedPinAttempts ?? 0;
      const nextConsecutive = prevConsecutive + 1;
      const nextTotal = totalFailures + 1;

      if (nextTotal >= HARD_LOCK_TOTAL_FAILURES) {
        return {
          success: false,
          lockedOut: true,
          attemptsRemaining: 0,
          reason: 'Trop d’échecs : reconnexion complète Google ou Apple obligatoire.',
        };
      }

      if (nextConsecutive >= MAX_PARENT_PIN_ATTEMPTS) {
        return {
          success: false,
          tempLocked: true,
          retryAfterSec: Math.ceil(TEMP_LOCK_DURATION_MS / 1000),
          attemptsRemaining: 0,
          reason: '5 essais incorrects : blocage temporaire de 5 minutes.',
        };
      }

      const remaining = Math.max(0, MAX_PARENT_PIN_ATTEMPTS - nextConsecutive);
      return {
        success: false,
        attemptsRemaining: remaining,
        reason: `Code PIN incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`,
      };
    }

    if (!this.validatePinFormat(enteredPin)) {
      return { success: false, reason: 'Le code PIN doit contenir exactement 4 chiffres.' };
    }

    const child = kids.find((k) => k.id === profileId);
    if (!child) {
      return { success: false, reason: 'Profil enfant introuvable.' };
    }
    if (child.tempLockedUntilMs && child.tempLockedUntilMs > nowMs) {
      const retryAfterSec = Math.max(1, Math.ceil((child.tempLockedUntilMs - nowMs) / 1000));
      return {
        success: false,
        tempLocked: true,
        retryAfterSec,
        attemptsRemaining: 0,
        reason: `Espace enfant verrouillé temporairement (${Math.ceil(retryAfterSec / 60)} min).`,
      };
    }
    if (matchesStoredPin(enteredPin, child)) {
      return { success: true, attemptsRemaining: MAX_PARENT_PIN_ATTEMPTS };
    }
    const cooldownExpired = Boolean(child.tempLockedUntilMs && child.tempLockedUntilMs <= nowMs);
    const prevConsecutive = cooldownExpired ? 0 : child.failedPinAttempts ?? 0;
    const nextConsecutive = prevConsecutive + 1;
    if (nextConsecutive >= MAX_PARENT_PIN_ATTEMPTS) {
      return {
        success: false,
        tempLocked: true,
        retryAfterSec: Math.ceil(TEMP_LOCK_DURATION_MS / 1000),
        attemptsRemaining: 0,
        reason: '5 essais incorrects : blocage temporaire de 5 minutes.',
      };
    }
    const remaining = Math.max(0, MAX_PARENT_PIN_ATTEMPTS - nextConsecutive);
    return {
      success: false,
      attemptsRemaining: remaining,
      reason: `Code PIN enfant incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`,
    };
  },

  applyFailedPinAttempt(profile: UserProfile, nowMs = Date.now()): UserProfile {
    if (profile.pinLockedOut) return profile;
    const cooldownExpired = Boolean(profile.tempLockedUntilMs && profile.tempLockedUntilMs <= nowMs);
    const prevConsecutive = cooldownExpired ? 0 : profile.failedPinAttempts ?? 0;
    const prevTotal = profile.totalFailedPinAttempts ?? profile.failedPinAttempts ?? 0;

    const nextConsecutive = prevConsecutive + 1;
    const nextTotal = prevTotal + 1;

    if (nextTotal >= HARD_LOCK_TOTAL_FAILURES) {
      return {
        ...profile,
        failedPinAttempts: MAX_PARENT_PIN_ATTEMPTS,
        totalFailedPinAttempts: nextTotal,
        tempLockedUntilMs: 0,
        pinLockedOut: true,
      };
    }

    if (nextConsecutive >= MAX_PARENT_PIN_ATTEMPTS) {
      return {
        ...profile,
        failedPinAttempts: MAX_PARENT_PIN_ATTEMPTS,
        totalFailedPinAttempts: nextTotal,
        tempLockedUntilMs: nowMs + TEMP_LOCK_DURATION_MS,
        pinLockedOut: false,
      };
    }

    return {
      ...profile,
      failedPinAttempts: nextConsecutive,
      totalFailedPinAttempts: nextTotal,
      tempLockedUntilMs: 0,
      pinLockedOut: false,
    };
  },

  resetPinLockout(profile: UserProfile): UserProfile {
    return {
      ...profile,
      failedPinAttempts: 0,
      totalFailedPinAttempts: 0,
      tempLockedUntilMs: 0,
      pinLockedOut: false,
    };
  },

  applyFailedChildPinAttempt(child: ChildAccount, nowMs = Date.now()): ChildAccount {
    const cooldownExpired = Boolean(child.tempLockedUntilMs && child.tempLockedUntilMs <= nowMs);
    const prevConsecutive = cooldownExpired ? 0 : child.failedPinAttempts ?? 0;
    const nextConsecutive = prevConsecutive + 1;
    if (nextConsecutive >= MAX_PARENT_PIN_ATTEMPTS) {
      return {
        ...child,
        failedPinAttempts: MAX_PARENT_PIN_ATTEMPTS,
        tempLockedUntilMs: nowMs + TEMP_LOCK_DURATION_MS,
      };
    }
    return {
      ...child,
      failedPinAttempts: nextConsecutive,
      tempLockedUntilMs: 0,
    };
  },

  resetChildPinLockout(child: ChildAccount): ChildAccount {
    return {
      ...child,
      failedPinAttempts: 0,
      tempLockedUntilMs: 0,
    };
  },

  verifyOAuthIdentityMatch(
    profile: UserProfile,
    authenticatedUid: string,
    authenticatedEmail: string,
  ): boolean {
    if (!profile.firebaseUid && !profile.oauthEmail) return false;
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
      totalFailedPinAttempts: 0,
      tempLockedUntilMs: 0,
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
    nowMs = Date.now(),
  ): Promise<AuthVerificationResult> {
    const totalFailures = profile.totalFailedPinAttempts ?? profile.failedPinAttempts ?? 0;
    if (profile.pinLockedOut || totalFailures >= HARD_LOCK_TOTAL_FAILURES) {
      return {
        success: false,
        lockedOut: true,
        reason: 'Biométrie bloquée après trop d’échecs. Vérification Google ou Apple requise.',
      };
    }
    if (profile.tempLockedUntilMs && profile.tempLockedUntilMs > nowMs) {
      return {
        success: false,
        tempLocked: true,
        reason: 'Profil verrouillé temporairement. Patientez avant de réessayer.',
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
