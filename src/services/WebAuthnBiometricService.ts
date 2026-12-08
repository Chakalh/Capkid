export interface BiometricCapability {
  supported: boolean;
  platformAuthenticatorAvailable: boolean;
  inIframe: boolean;
  reason?: string;
}

export interface BiometricEnrollmentResult {
  success: boolean;
  credentialId?: string;
  deviceLabel?: string;
  reason?: string;
}

export interface BiometricAuthResult {
  success: boolean;
  reason?: string;
}

function generateRandomChallenge(byteLength = 32): Uint8Array<ArrayBuffer> {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Générateur cryptographique WebCrypto indisponible sur cet appareil.');
  }
  const buffer = new ArrayBuffer(byteLength);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Cet appareil';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android (Empreinte / Reconnaissance faciale)';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone / iPad (Face ID / Touch ID)';
  if (/Mac/i.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Capteur biométrique appareil';
}

function mapWebAuthnError(err: unknown, context: 'register' | 'verify'): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError') {
    return context === 'register'
      ? 'Association biométrique annulée ou bloquée (vérifiez que votre écran a un verrouillage empreinte/visage actif et que vous êtes hors iframe).'
      : 'Vérification biométrique annulée ou non reconnue par l’appareil.';
  }
  if (name === 'SecurityError') {
    return 'WebAuthn bloqué sur ce contexte (ouvrez CapKid en HTTPS dans Chrome/Safari hors aperçu intégré).';
  }
  if (name === 'InvalidStateError') {
    return 'Cet appareil est déjà associé à ce profil.';
  }
  if (name === 'NotSupportedError') {
    return 'Aucun capteur biométrique compatible détecté sur ce navigateur.';
  }
  return err instanceof Error
    ? `Erreur biométrie : ${err.message}`
    : 'Impossible d’accéder au capteur biométrique de l’appareil.';
}

export const WebAuthnBiometricService = {
  isWebAuthnSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      'credentials' in navigator &&
      typeof window.PublicKeyCredential !== 'undefined'
    );
  },

  async checkCapability(): Promise<BiometricCapability> {
    const inIframe =
      typeof window !== 'undefined' && window.self !== window.top;

    if (!this.isWebAuthnSupported()) {
      return {
        supported: false,
        platformAuthenticatorAvailable: false,
        inIframe,
        reason: 'Biométrie WebAuthn non supportée sur ce navigateur.',
      };
    }

    try {
      const available =
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
        'function'
          ? await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
          : false;

      if (!available) {
        return {
          supported: true,
          platformAuthenticatorAvailable: false,
          inIframe,
          reason:
            'Aucun capteur empreinte/visage configuré sur cet appareil (vérifiez les réglages sécurité du téléphone).',
        };
      }

      if (inIframe) {
        return {
          supported: true,
          platformAuthenticatorAvailable: true,
          inIframe: true,
          reason:
            'Ouvert dans un aperçu intégré : ouvrez CapKid dans Chrome/Safari pour déclencher la biométrie matérielle.',
        };
      }

      return {
        supported: true,
        platformAuthenticatorAvailable: true,
        inIframe: false,
      };
    } catch {
      return {
        supported: true,
        platformAuthenticatorAvailable: false,
        inIframe,
        reason: 'Impossible de vérifier le capteur biométrique de l’appareil.',
      };
    }
  },

  async registerDeviceBiometric(
    profileId: string,
    profileName: string,
  ): Promise<BiometricEnrollmentResult> {
    const cap = await this.checkCapability();
    if (!cap.supported || !cap.platformAuthenticatorAvailable) {
      return {
        success: false,
        reason:
          cap.reason ||
          'Capteur biométrique indisponible sur cet appareil.',
      };
    }

    try {
      const userIdBytes = new TextEncoder().encode(`capkid-parent-${profileId}`);
      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge: generateRandomChallenge(32),
          rp: {
            name: 'CapKid',
          },
          user: {
            id: userIdBytes,
            name: `capkid-${profileId}@local`,
            displayName: `${profileName} (CapKid)`,
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 }, // ES256
            { type: 'public-key', alg: -257 }, // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'preferred',
            userVerification: 'required',
          },
          timeout: 60000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;

      if (!credential || !credential.rawId) {
        return {
          success: false,
          reason: 'Aucune clé biométrique renvoyée par l’appareil.',
        };
      }

      const credentialId = toBase64Url(credential.rawId);
      const deviceLabel = detectDeviceLabel();
      return {
        success: true,
        credentialId,
        deviceLabel,
      };
    } catch (err) {
      return {
        success: false,
        reason: mapWebAuthnError(err, 'register'),
      };
    }
  },

  async authenticateWithDeviceBiometric(
    credentialId: string,
    methodLabel: string,
  ): Promise<BiometricAuthResult> {
    if (!this.isWebAuthnSupported()) {
      return {
        success: false,
        reason: 'Biométrie WebAuthn indisponible sur ce navigateur.',
      };
    }
    if (!credentialId) {
      return {
        success: false,
        reason:
          'Cet appareil n’est pas encore relié à votre profil. Connectez-vous par PIN puis reliez votre empreinte/visage dans Paramètres.',
      };
    }

    try {
      const challengeBytes = generateRandomChallenge(32);
      const expectedChallengeB64 = toBase64Url(challengeBytes.buffer);
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: challengeBytes,
          allowCredentials: [
            {
              id: fromBase64Url(credentialId),
              type: 'public-key',
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion || !assertion.rawId) {
        return {
          success: false,
          reason: `Échec de vérification ${methodLabel} sur l’appareil.`,
        };
      }

      if (toBase64Url(assertion.rawId) !== credentialId) {
        return {
          success: false,
          reason: 'Identifiant de clé biométrique incompatible avec ce profil.',
        };
      }

      const response = assertion.response as AuthenticatorAssertionResponse | undefined;
      if (!response?.clientDataJSON) {
        return {
          success: false,
          reason: 'Réponse cryptographique WebAuthn incomplète.',
        };
      }

      const clientData = JSON.parse(
        new TextDecoder().decode(response.clientDataJSON),
      ) as { type?: string; challenge?: string; origin?: string };

      if (
        clientData.type !== 'webauthn.get' ||
        clientData.challenge !== expectedChallengeB64 ||
        (typeof window !== 'undefined' && clientData.origin !== window.location.origin)
      ) {
        return {
          success: false,
          reason: 'Défi ou origine WebAuthn invalide : vérification biométrique refusée.',
        };
      }

      return {
        success: true,
        reason: `Identité vérifiée par l’appareil (${methodLabel})`,
      };
    } catch (err) {
      return {
        success: false,
        reason: mapWebAuthnError(err, 'verify'),
      };
    }
  },
};
