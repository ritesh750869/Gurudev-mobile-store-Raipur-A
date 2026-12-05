import React, { useEffect, useState } from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { formatFirestoreUiError } from '../services/firebase';

interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

function formatDeleteAccountError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('auth/popup-closed-by-user') ||
    raw.includes('auth/cancelled-popup-request')
  ) {
    return 'Google verification popup was closed before confirming. Your account has not been deleted.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Your browser blocked the verification popup. Please allow popups and try again.';
  }
  if (raw.includes('auth/user-mismatch')) {
    return 'Please select the same Gmail account that is currently signed in to confirm deletion.';
  }
  if (raw.includes('auth/requires-recent-login')) {
    return 'Please verify your Google account in the confirmation popup to complete permanent deletion.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error while deleting your account. Please check your connection and try again.';
  }
  return formatFirestoreUiError(err);
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setLoading(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleConfirmDelete = async () => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      await onConfirm();
      setLoading(false);
    } catch (err) {
      setError(formatDeleteAccountError(err));
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-account-modal-title"
      aria-describedby="delete-account-modal-description"
    >
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close delete account confirmation"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="px-7 pt-8 pb-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mx-auto shadow-xs">
            <Trash2 className="w-7 h-7" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <h2
              id="delete-account-modal-title"
              className="font-display text-2xl font-bold text-slate-900"
            >
              Delete Account
            </h2>
            <p
              id="delete-account-modal-description"
              className="text-sm text-slate-600 leading-relaxed"
            >
              Are you sure you want to delete your account? This action will permanently remove your account from this website.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium leading-relaxed text-left"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="w-full sm:flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={loading}
              className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>Yes, Delete Account</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
