import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Ban, CheckCircle2, Crown, Lock, LogIn, ShieldCheck, X } from 'lucide-react';
import { PrivacyPolicyView } from './PrivacyPolicyView';
import {
  ADMIN_EMAIL,
  AdminDeviceLimitExceededError,
  auth,
  DeletedAccountError,
  DeviceAlreadyLoggedInError,
  formatFirestoreUiError,
  isOwnerAdminUser,
  signInWithGoogle,
  UserAccountBlockedError,
} from '../services/firebase';
import type { DeletedAccountRecord, UserBlockRecord } from '../types/store';
import { formatUserBlockExpiry, isUserCurrentlyBlocked } from '../utils/bookingLogic';
import {
  ACTIVE_DEVICE_LOGIN_STORAGE_KEY,
  ADMIN_ALREADY_LOGIN_MESSAGE,
  canSignInOnThisDevice,
  CUSTOMER_ALREADY_LOGIN_MESSAGE,
  formatDeletedAccountMessage,
  getActiveDeviceLogin,
  resetAdminLockout,
  type DeviceActiveLoginLock,
} from '../utils/security';

interface AuthModalProps {
  isOpen: boolean;
  intent?: 'customer' | 'owner';
  blockedRecord?: UserBlockRecord | null;
  deletedRecord?: DeletedAccountRecord | null;
  accountDeletedNotice?: boolean;
  adminDeviceLimitNotice?: boolean;
  customerDeviceLimitNotice?: boolean;
  onClose: () => void;
  onSuccess: (isOwner: boolean) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  intent = 'customer',
  blockedRecord = null,
  deletedRecord = null,
  accountDeletedNotice = false,
  adminDeviceLimitNotice = false,
  customerDeviceLimitNotice = false,
  onClose,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [privacyConsentAccepted, setPrivacyConsentAccepted] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const consentCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [localBlockedRecord, setLocalBlockedRecord] = useState<UserBlockRecord | null>(null);
  const [localDeletedRecord, setLocalDeletedRecord] = useState<DeletedAccountRecord | null>(null);
  const [localAdminDeviceLimit, setLocalAdminDeviceLimit] = useState(false);
  const [localCustomerDeviceLimit, setLocalCustomerDeviceLimit] = useState(false);
  const [activeDeviceLock, setActiveDeviceLock] =
    useState<DeviceActiveLoginLock | null>(() => getActiveDeviceLogin(auth.currentUser));

  const isOwnerFlow = intent === 'owner';

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPrivacyConsentAccepted(false);
    setConsentError('');
    setShowPrivacyPolicy(false);
    setLocalBlockedRecord(blockedRecord && isUserCurrentlyBlocked(blockedRecord) ? blockedRecord : null);
    setLocalDeletedRecord(deletedRecord || null);
    setLocalAdminDeviceLimit(Boolean(adminDeviceLimitNotice));
    setLocalCustomerDeviceLimit(Boolean(customerDeviceLimitNotice));
    setActiveDeviceLock(getActiveDeviceLogin(auth.currentUser));

    const handleStorageChange = (event: StorageEvent) => {
      if (
        event.key === ACTIVE_DEVICE_LOGIN_STORAGE_KEY ||
        event.key === null
      ) {
        setActiveDeviceLock(getActiveDeviceLogin(auth.currentUser));
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [
    isOpen,
    intent,
    blockedRecord,
    deletedRecord,
    adminDeviceLimitNotice,
    customerDeviceLimitNotice,
  ]);

  useEffect(() => {
    if (!showPrivacyPolicy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowPrivacyPolicy(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPrivacyPolicy]);

  if (!isOpen) return null;

  const formatGoogleAuthError = (err: unknown): string => {
    if (err instanceof AdminDeviceLimitExceededError) {
      return ADMIN_ALREADY_LOGIN_MESSAGE;
    }
    if (err instanceof DeletedAccountError) {
      return err.message;
    }
    if (err instanceof UserAccountBlockedError) {
      return err.message;
    }
    if (err instanceof DeviceAlreadyLoggedInError) {
      return err.message;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('Account Permanently Deleted') ||
      msg.includes('auth/account-deleted')
    ) {
      return msg;
    }
    if (msg.includes('Already Logged In') || msg.includes('auth/already-logged-in')) {
      return msg;
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Your browser blocked the Google Sign-In popup. Please allow popups for this site and click "Continue with Google" again.';
    }
    if (
      msg.includes('auth/popup-closed-by-user') ||
      msg.includes('auth/cancelled-popup-request')
    ) {
      return 'Google Sign-In popup was closed before completing authentication. Please try again.';
    }
    if (msg.includes('auth/unauthorized-domain')) {
      return 'This domain is not yet listed under Firebase Console -> Authentication -> Settings -> Authorized domains.';
    }
    if (msg.includes('auth/network-request-failed')) {
      return 'Network error while connecting to Google Sign-In. Please check your connection and try again.';
    }
    if (msg.includes('auth/account-exists-with-different-credential')) {
      return 'This email is linked to another sign-in provider. Please use the matching Google account.';
    }
    return formatFirestoreUiError(err);
  };

  const handleGoogleAuth = async () => {
    if (!privacyConsentAccepted) {
      setConsentError(
        'Please agree to the Privacy Notice before continuing with Login or Sign Up.'
      );
      consentCheckboxRef.current?.focus();
      return;
    }

    if (!isOwnerFlow) {
      const deviceCheck = canSignInOnThisDevice(auth.currentUser);
      setActiveDeviceLock(deviceCheck.activeLock);
      if (!deviceCheck.allowed) {
        setLocalCustomerDeviceLimit(true);
        setError(deviceCheck.message || CUSTOMER_ALREADY_LOGIN_MESSAGE);
        return;
      }
    }

    setError('');
    setConsentError('');
    setLocalBlockedRecord(null);
    setLocalDeletedRecord(null);
    setLocalAdminDeviceLimit(false);
    setLocalCustomerDeviceLimit(false);
    setLoading(true);
    try {
      const user = await signInWithGoogle({ allowOwnerBypass: isOwnerFlow });
      const isOwner = isOwnerAdminUser(user);

      if (intent === 'owner' && !isOwner) {
        setError(
          `Signed in as ${user.email || 'customer'}. Admin Panel access is strictly reserved for the store owner account (${ADMIN_EMAIL}).`
        );
        return;
      }

      if (isOwner) {
        resetAdminLockout();
      }

      onSuccess(isOwner);
      onClose();
    } catch (err) {
      if (err instanceof AdminDeviceLimitExceededError) {
        setLocalAdminDeviceLimit(true);
        setError(ADMIN_ALREADY_LOGIN_MESSAGE);
        return;
      }
      if (err instanceof DeletedAccountError) {
        setLocalDeletedRecord(err.deletedRecord);
        setError(err.message);
        return;
      }
      if (err instanceof UserAccountBlockedError) {
        setLocalBlockedRecord(err.blockRecord);
        setError(err.message);
        return;
      }
      if (err instanceof DeviceAlreadyLoggedInError) {
        setActiveDeviceLock(getActiveDeviceLogin(auth.currentUser));
        setLocalCustomerDeviceLimit(true);
        setError(CUSTOMER_ALREADY_LOGIN_MESSAGE);
        return;
      }
      setError(formatGoogleAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const isDeviceLockedByOtherSession = !isOwnerFlow && Boolean(activeDeviceLock);
  const displayedAdminDeviceLimit =
    localAdminDeviceLimit || Boolean(adminDeviceLimitNotice);
  const displayedCustomerDeviceLimit =
    !displayedAdminDeviceLimit &&
    (localCustomerDeviceLimit || Boolean(customerDeviceLimitNotice));
  const displayedDeletedRecord = localDeletedRecord || deletedRecord || null;
  const displayedBlockedRecord =
    localBlockedRecord && isUserCurrentlyBlocked(localBlockedRecord)
      ? localBlockedRecord
      : blockedRecord && isUserCurrentlyBlocked(blockedRecord)
      ? blockedRecord
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors z-10"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="px-6 sm:px-8 pt-7 sm:pt-8 pb-5 text-center bg-gradient-to-b from-blue-50/90 to-white">
          <div
            className={`w-14 h-14 rounded-2xl text-white flex items-center justify-center mx-auto mb-3 shadow-md ${
              isOwnerFlow ? 'bg-[#09205E]' : 'bg-blue-600'
            }`}
          >
            {isOwnerFlow ? (
              <Crown className="w-7 h-7 text-amber-400" />
            ) : (
              <LogIn className="w-7 h-7" />
            )}
          </div>
          <h2
            id="auth-modal-title"
            className="font-display text-2xl font-bold text-slate-900"
          >
            {isOwnerFlow ? 'Owner Admin Sign-In' : 'Welcome to Gurudev Store'}
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            {isOwnerFlow
              ? `Sign in with the verified store owner Google account (${ADMIN_EMAIL}) to open the Admin Panel.`
              : 'Sign in quickly with your Google Account to book phones, view booking history, or access store controls.'}
          </p>
        </div>

        <div className="px-6 sm:px-8 pb-7 sm:pb-8 space-y-5">
          {accountDeletedNotice && !displayedBlockedRecord && !displayedDeletedRecord && !error && (
            <div
              role="status"
              data-testid="account-deleted-banner"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium leading-relaxed flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold text-emerald-950">Account Deleted</p>
                <p className="mt-0.5">
                  Your account and associated data have been permanently removed. Sign in with another Google account to continue.
                </p>
              </div>
            </div>
          )}

          {displayedDeletedRecord && (
            <div
              role="alert"
              data-testid="deleted-account-blocked-banner"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 font-medium leading-relaxed flex items-start gap-2.5"
            >
              <Ban className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold text-red-950">Account Permanently Deleted</p>
                <p>{formatDeletedAccountMessage(displayedDeletedRecord.email)}</p>
              </div>
            </div>
          )}

          {displayedBlockedRecord && (
            <div
              role="alert"
              data-testid="account-blocked-banner"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 font-medium leading-relaxed flex items-start gap-2.5"
            >
              <Ban className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold text-red-950">
                  {displayedBlockedRecord.blockType === 'temporary'
                    ? 'Account Temporarily Blocked'
                    : 'Account Permanently Blocked'}
                </p>
                <p>
                  {displayedBlockedRecord.blockType === 'temporary' &&
                  displayedBlockedRecord.blockExpiresAtMs
                    ? `Your account (${displayedBlockedRecord.email}) is blocked until ${formatUserBlockExpiry(
                        displayedBlockedRecord.blockExpiresAtMs
                      )}. Login and booking access are disabled.`
                    : `Your account (${displayedBlockedRecord.email}) has been permanently blocked from logging in or booking phones.`}
                </p>
                {displayedBlockedRecord.reason && (
                  <p className="text-red-800">
                    <span className="font-semibold">Reason:</span>{' '}
                    {displayedBlockedRecord.reason}
                  </p>
                )}
              </div>
            </div>
          )}

          {(isDeviceLockedByOtherSession || displayedCustomerDeviceLimit) &&
            !displayedAdminDeviceLimit && (
            <div
              role="alert"
              data-testid="already-logged-in-banner"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium leading-relaxed flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <p className="font-bold text-sm text-amber-950">
                {CUSTOMER_ALREADY_LOGIN_MESSAGE}
              </p>
            </div>
          )}

          {displayedAdminDeviceLimit && (
            <div
              role="alert"
              data-testid="admin-already-login-banner"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-bold text-center"
            >
              {ADMIN_ALREADY_LOGIN_MESSAGE}
            </div>
          )}

          {error &&
            !displayedAdminDeviceLimit &&
            !displayedCustomerDeviceLimit &&
            !isDeviceLockedByOtherSession &&
            !displayedBlockedRecord &&
            !displayedDeletedRecord && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={loading || isDeviceLockedByOtherSession}
            className="w-full py-3.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-sm flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {loading
              ? 'Signing in with Google...'
              : isDeviceLockedByOtherSession
              ? CUSTOMER_ALREADY_LOGIN_MESSAGE
              : 'Continue with Google'}
          </button>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2.5 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900">Instant Store Reservation:</strong> Verified Google accounts can reserve any available smartphone and manage bookings under My Bookings.
              </span>
            </div>
            {isOwnerFlow && (
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900">Store Owner:</strong> Sign in with the authorized owner Google account to open the Admin Panel.
                </span>
              </div>
            )}
          </div>

          {/* Mandatory Privacy Notice Consent Checkbox */}
          <div
            className={`rounded-xl border p-3.5 transition-colors ${
              consentError
                ? 'border-red-300 bg-red-50/70'
                : privacyConsentAccepted
                ? 'border-blue-200 bg-blue-50/40'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <label
              htmlFor="auth-privacy-consent-checkbox"
              className="flex items-start gap-3 cursor-pointer select-none"
            >
              <input
                ref={consentCheckboxRef}
                id="auth-privacy-consent-checkbox"
                type="checkbox"
                required
                checked={privacyConsentAccepted}
                aria-invalid={Boolean(consentError)}
                aria-describedby={
                  consentError ? 'auth-privacy-consent-error' : undefined
                }
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPrivacyConsentAccepted(checked);
                  if (checked) {
                    setConsentError('');
                  }
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 accent-blue-600 focus:ring-2 focus:ring-blue-600 focus:ring-offset-1 cursor-pointer"
              />
              <span className="text-xs sm:text-[13px] leading-relaxed text-slate-700">
                I agree to the{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowPrivacyPolicy(true);
                  }}
                  className="font-semibold text-blue-600 hover:text-blue-700 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xs cursor-pointer"
                >
                  Privacy Notice
                </button>{' '}
                and consent to my data being used for account and booking-related services.
              </span>
            </label>

            {consentError && (
              <p
                id="auth-privacy-consent-error"
                role="alert"
                className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{consentError}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Full Privacy Policy Overlay Modal */}
      {showPrivacyPolicy && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Privacy Policy – Gurudev Mobile Store"
          onClick={() => setShowPrivacyPolicy(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[90dvh] flex flex-col bg-slate-50 rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-white border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                  Privacy Notice &amp; Policy
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyPolicy(false)}
                aria-label="Close Privacy Policy"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              <PrivacyPolicyView embedded />
            </div>

            <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowPrivacyPolicy(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrivacyConsentAccepted(true);
                  setConsentError('');
                  setShowPrivacyPolicy(false);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors shadow-xs"
              >
                I Agree &amp; Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
