import React, { useState } from 'react';
import { Delete, Fingerprint, Loader2, ScanFace } from 'lucide-react';
import type { AuthVerificationResult } from '../services/AuthService';

interface PinKeypadProps {
  isParent: boolean;
  biometricEnabled?: boolean;
  biometricLinked?: boolean;
  disabled?: boolean;
  onSubmitPin: (pin: string) => Promise<AuthVerificationResult> | AuthVerificationResult;
  onBiometric?: (method: 'Face ID' | 'Touch ID / Empreinte') => Promise<{ success: boolean; reason?: string }> | void;
}

export const PinKeypad: React.FC<PinKeypadProps> = ({
  isParent,
  biometricEnabled = true,
  biometricLinked = false,
  disabled = false,
  onSubmitPin,
  onBiometric,
}) => {
  const [buffer, setBuffer] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bioLoading, setBioLoading] = useState<'Face ID' | 'Touch ID / Empreinte' | null>(null);

  const handleDigit = async (digit: string) => {
    if (disabled || submitting || buffer.length >= 4) return;
    setErrorMsg(null);
    const next = buffer + digit;
    setBuffer(next);
    if (next.length === 4) {
      setSubmitting(true);
      try {
        const result = await onSubmitPin(next);
        if (!result.success) {
          setErrorMsg(result.reason || 'Code PIN incorrect');
          setTimeout(() => {
            setBuffer('');
          }, 360);
        }
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleBackspace = () => {
    if (disabled || submitting || buffer.length === 0) return;
    setErrorMsg(null);
    setBuffer((prev) => prev.slice(0, -1));
  };

  const handleBiometricClick = async (method: 'Face ID' | 'Touch ID / Empreinte') => {
    if (disabled || !onBiometric || bioLoading) return;
    setErrorMsg(null);
    setBioLoading(method);
    try {
      const res = await onBiometric(method);
      if (res && !res.success && res.reason) {
        setErrorMsg(res.reason);
      }
    } finally {
      setBioLoading(null);
    }
  };

  const accentFilled = isParent
    ? 'bg-orange-600 border-orange-600 dark:bg-orange-500 dark:border-orange-500'
    : 'bg-sky-600 border-sky-600 dark:bg-sky-400 dark:border-sky-400';

  return (
    <div className="flex flex-col items-center gap-3">
      {isParent && biometricEnabled && onBiometric && (
        <div className="w-full space-y-1.5">
          <div className="grid w-full grid-cols-2 gap-2">
            <button
              type="button"
              disabled={disabled || bioLoading !== null}
              onClick={() => void handleBiometricClick('Face ID')}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {bioLoading === 'Face ID' ? (
                <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-teal-400" />
              ) : (
                <ScanFace className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              )}
              <span>Visage / Face ID</span>
            </button>
            <button
              type="button"
              disabled={disabled || bioLoading !== null}
              onClick={() => void handleBiometricClick('Touch ID / Empreinte')}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {bioLoading === 'Touch ID / Empreinte' ? (
                <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-teal-400" />
              ) : (
                <Fingerprint className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              )}
              <span>Empreinte</span>
            </button>
          </div>
          <p className="text-center text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
            {biometricLinked
              ? 'Capteur biométrique relié à cet appareil (WebAuthn)'
              : 'Non relié à cet appareil — déverrouillez par PIN puis reliez dans Paramètres'}
          </p>
        </div>
      )}

      <div className="flex items-center justify-center gap-3 py-1" aria-label="Saisie code PIN">
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < buffer.length;
          return (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border-2 transition-colors ${
                errorMsg
                  ? 'border-red-600 bg-red-600 dark:border-red-400 dark:bg-red-400'
                  : filled
                    ? accentFilled
                    : 'border-slate-300 dark:border-slate-600 bg-transparent'
              }`}
            />
          );
        })}
      </div>

      {errorMsg && (
        <p className="text-xs font-semibold text-red-600 dark:text-red-400 text-center">
          {errorMsg}
        </p>
      )}

      <div className="grid w-full max-w-[252px] grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled || submitting}
            onClick={() => void handleDigit(d)}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base font-bold text-slate-900 dark:text-slate-100 hover:bg-orange-50 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-45 transition-all tabular-nums"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || submitting}
          onClick={() => {
            setBuffer('');
            setErrorMsg(null);
          }}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 whitespace-nowrap"
        >
          Effacer
        </button>
        <button
          type="button"
          disabled={disabled || submitting}
          onClick={() => void handleDigit('0')}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base font-bold text-slate-900 dark:text-slate-100 hover:bg-orange-50 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-45 transition-all tabular-nums"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleBackspace}
          aria-label="Corriger le dernier chiffre"
          disabled={disabled || submitting || buffer.length === 0}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 transition-colors"
        >
          <Delete className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
