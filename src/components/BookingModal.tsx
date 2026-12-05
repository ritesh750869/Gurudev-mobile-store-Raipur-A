import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Phone as PhoneIcon,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { Booking, BookingFormInput, Phone, UserProfile } from '../types/store';
import {
  BOOKING_TIME_SLOTS,
  formatDisplayDate,
  formatINR,
  getTodayIsoDate,
  parseColorList,
  resolveBookingColor,
  validateBookingInput,
} from '../utils/bookingLogic';
import {
  buildBookingSubmissionFingerprint,
  generateBookingAttemptId,
} from '../utils/security';
import {
  formatFirestoreUiError,
  prefetchBookingRateLimit,
} from '../services/firebase';
import { PhoneStudioImage } from './PhoneStudioImage';

interface BookingModalProps {
  phone: Phone | null;
  userProfile: UserProfile | null;
  emailVerified: boolean;
  hasRemoteCatalog: boolean;
  onClose: () => void;
  onBackToHome?: () => void;
  onSubmitBooking: (
    phone: Phone,
    form: BookingFormInput,
    options?: { bookingId?: string }
  ) => Promise<Booking>;
  onViewMyBookings: () => void;
  onOpenGoogleAuth?: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  phone,
  userProfile,
  emailVerified,
  hasRemoteCatalog,
  onClose,
  onBackToHome,
  onSubmitBooking,
  onViewMyBookings,
  onOpenGoogleAuth,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [errors, setErrors] = useState<Partial<Record<keyof BookingFormInput, string>>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [slowNetworkNotice, setSlowNetworkNotice] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);
  const bookingAttemptIdRef = useRef('');
  const bookingAttemptKeyRef = useRef('');

  const phoneId = phone?.id ?? null;
  const userUid = userProfile?.uid ?? '';
  const availableColors = phone ? parseColorList(phone.specs?.color || '') : [];
  const defaultColor = availableColors[0] || (phone?.specs?.color || '').trim();

  const resetFormFields = (nextColor = defaultColor) => {
    setCustomerName('');
    setMobileNumber('');
    setBookingDate('');
    setBookingTime('');
    setSelectedColor(nextColor);
    setErrors({});
    setSubmitError('');
    setSlowNetworkNotice(false);
    bookingAttemptIdRef.current = '';
    bookingAttemptKeyRef.current = '';
  };

  // Always start with completely empty fields whenever the modal opens, closes, or switches phones
  useEffect(() => {
    submitLockRef.current = false;
    setSubmitting(false);
    resetFormFields(defaultColor);
    setConfirmedBooking(null);
  }, [phoneId, defaultColor]);

  // Pre-warm booking rate-limit cache as soon as the modal opens so submit takes only 1 Firestore RTT
  useEffect(() => {
    if (!phoneId || !userUid || !emailVerified) return;
    void prefetchBookingRateLimit(userUid).catch(() => {});
  }, [phoneId, userUid, emailVerified]);

  // Show helpful slow-connection status if mobile network takes longer than 4.5s
  useEffect(() => {
    if (!submitting) {
      setSlowNetworkNotice(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSlowNetworkNotice(true);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [submitting]);

  useEffect(() => {
    if (!phone) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [phone, submitting, onClose]);

  if (!phone) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || confirmedBooking) {
      return;
    }
    setSubmitError('');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSubmitError(
        'No internet connection detected. Please check your mobile data or Wi-Fi and try again.'
      );
      return;
    }

    if (!emailVerified) {
      setSubmitError(
        'Please sign in with your verified Google account before confirming a booking.'
      );
      return;
    }

    const chosenColor = resolveBookingColor(phone.specs?.color || '', selectedColor);
    const formInput: BookingFormInput = {
      customerName,
      mobileNumber,
      bookingDate,
      bookingTime,
      ...(chosenColor ? { selectedColor: chosenColor } : {}),
    };

    const validation = validateBookingInput(formInput);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    // Reuse the same bookingId across retries of identical inputs so flaky networks never create duplicates
    const attemptKey = buildBookingSubmissionFingerprint(userUid || 'anon', phone.id, formInput);
    if (!bookingAttemptIdRef.current || bookingAttemptKeyRef.current !== attemptKey) {
      bookingAttemptIdRef.current = generateBookingAttemptId();
      bookingAttemptKeyRef.current = attemptKey;
    }

    setErrors({});
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const created = await onSubmitBooking(phone, formInput, {
        bookingId: bookingAttemptIdRef.current,
      });
      resetFormFields();
      setConfirmedBooking(created);
      modalContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setSubmitError(
          hasRemoteCatalog
            ? 'Your account could not complete this booking. Please ensure you are signed in with Google and the selected phone is Available.'
            : 'Booking could not be saved right now. Please sign in with a verified Google account or ask the store owner to publish inventory.'
        );
      } else {
        setSubmitError(formatFirestoreUiError(err));
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        ref={modalContainerRef}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${
          confirmedBooking ? 'max-w-xl' : 'max-w-2xl'
        } bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col`}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close booking dialog"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors z-10 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <X className="w-4 h-4" />
        </button>

        {confirmedBooking ? (
          /* Booking Request Successful Confirmation View */
          <div
            data-testid="booking-success-card"
            className="px-6 py-8 sm:px-9 sm:py-9 text-center overflow-y-auto space-y-5"
          >
            <div className="w-16 h-16 rounded-full bg-[#10B981] text-white flex items-center justify-center mx-auto shadow-md shadow-emerald-500/20">
              <Check className="w-8 h-8 stroke-[2.75]" />
            </div>

            <div>
              <h2
                id="booking-modal-title"
                className="font-display text-2xl sm:text-[26px] font-bold text-[#059669] leading-tight"
              >
                Booking Request Successful!
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Your booking request has been submitted successfully. Please wait for admin approval.
              </p>
            </div>

            <div className="bg-[#F4F7FC] border border-slate-200/80 rounded-2xl p-4 sm:p-5 text-left">
              <h3 className="font-display text-base font-bold text-slate-900 text-center mb-4">
                Booking Details
              </h3>

              <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
                <PhoneStudioImage
                  src={confirmedBooking.phoneImageUrl}
                  alt={confirmedBooking.phoneName}
                  containerClassName="w-24 h-24 rounded-2xl bg-white border border-slate-200/70 p-2 shrink-0"
                  iconSizeClass="w-8 h-8"
                  showFallbackTitle={false}
                />

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-x-7 gap-y-3 text-sm w-full">
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Phone</span>
                    <span className="font-semibold text-slate-900 block leading-snug">
                      {confirmedBooking.phoneName}
                    </span>
                    {confirmedBooking.phoneColor && (
                      <span className="text-xs text-slate-600 block leading-snug mt-0.5">
                        Color: {confirmedBooking.phoneColor}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Date</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums block leading-snug">
                      {formatDisplayDate(confirmedBooking.bookingDate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Name</span>
                    <span className="font-semibold text-slate-900 block leading-snug">
                      {confirmedBooking.customerName}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Time</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums block leading-snug">
                      {confirmedBooking.bookingTime}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Mobile</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums block leading-snug">
                      {confirmedBooking.mobileNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block leading-snug">Status</span>
                    <span className="inline-flex items-center px-2.5 py-0.5 mt-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-700 text-xs font-semibold">
                      {confirmedBooking.status}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewMyBookings();
                }}
                className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-[#0057FF] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                View My Bookings
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onBackToHome) {
                    onBackToHome();
                  } else {
                    onClose();
                  }
                }}
                className="w-full sm:w-auto px-6 py-2.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Back to Home
              </button>
            </div>
          </div>
        ) : (
          /* Book Your Mobile Form View */
          <div className="overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 bg-blue-50/70 flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-blue-600" aria-hidden="true" />
              <h2
                id="booking-modal-title"
                className="font-display text-xl font-bold text-blue-950"
              >
                Book Your Mobile
              </h2>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Left Phone Summary */}
              <div className="md:col-span-5 bg-slate-50 rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <PhoneStudioImage
                  src={phone.imageUrl}
                  alt={phone.name}
                  containerClassName="aspect-[4/3] rounded-xl p-3"
                  iconSizeClass="w-10 h-10"
                />
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {phone.name}
                  </h3>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="font-mono font-bold text-lg text-slate-900 tabular-nums">
                      {formatINR(phone.price)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      {phone.status}
                    </span>
                  </div>
                  {(phone.specs?.ramStorage || selectedColor || phone.specs?.color) && (
                    <div className="mt-2 pt-2 border-t border-slate-200/80 space-y-1 text-xs text-slate-600">
                      {phone.specs?.ramStorage && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-slate-500 shrink-0">RAM / Storage:</span>
                          <span className="font-semibold text-slate-800 text-right">
                            {phone.specs.ramStorage}
                          </span>
                        </div>
                      )}
                      {(selectedColor || phone.specs?.color) && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-slate-500 shrink-0">Color:</span>
                          <span className="font-semibold text-slate-800 text-right">
                            {selectedColor || phone.specs.color}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-slate-500 mt-2">
                    Reserve now and pay in person at Gurudev Mobile Store. No online payment required.
                  </p>
                </div>
              </div>

              {/* Right Form */}
              <form
                onSubmit={handleSubmit}
                autoComplete="off"
                className="md:col-span-7 space-y-3.5"
                noValidate
              >
                <p className="text-xs font-semibold text-blue-900">
                  Fill in the booking details
                </p>

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium space-y-2"
                  >
                    <p>{submitError}</p>
                    {!emailVerified && onOpenGoogleAuth && (
                      <button
                        type="button"
                        onClick={onOpenGoogleAuth}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 transition-colors"
                      >
                        Sign in with Google
                      </button>
                    )}
                  </div>
                )}

                {availableColors.length > 1 && (
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Select Color *
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Select mobile color"
                      className="flex flex-wrap gap-2"
                    >
                      {availableColors.map((colorOption) => {
                        const isSelected =
                          (selectedColor || defaultColor).toLowerCase() ===
                          colorOption.toLowerCase();
                        return (
                          <button
                            key={colorOption}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={submitting}
                            onClick={() => setSelectedColor(colorOption)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-60 ${
                              isSelected
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400 hover:bg-blue-50/50'
                            }`}
                          >
                            {colorOption}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="booking-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Your Name *
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="booking-name"
                        type="text"
                        autoComplete="off"
                        disabled={submitting}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Enter your full name"
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm text-slate-900 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 ${
                          errors.customerName
                            ? 'border-red-400 focus:ring-red-500/20'
                            : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                        }`}
                        required
                      />
                  </div>
                  {errors.customerName && (
                    <p className="text-xs text-red-600 mt-1">{errors.customerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-mobile"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Mobile Number *
                  </label>
                  <div className="relative">
                    <PhoneIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="booking-mobile"
                      type="tel"
                      autoComplete="off"
                      disabled={submitting}
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm text-slate-900 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 ${
                        errors.mobileNumber
                          ? 'border-red-400 focus:ring-red-500/20'
                          : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                      }`}
                      required
                    />
                  </div>
                  {errors.mobileNumber && (
                    <p className="text-xs text-red-600 mt-1">{errors.mobileNumber}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="booking-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Select Date *
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="booking-date"
                        type="date"
                        disabled={submitting}
                        min={getTodayIsoDate()}
                        value={bookingDate}
                        onChange={(e) => setBookingDate(e.target.value)}
                        className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 ${
                          errors.bookingDate
                            ? 'border-red-400 focus:ring-red-500/20'
                            : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                        }`}
                        required
                      />
                    </div>
                    {errors.bookingDate && (
                      <p className="text-xs text-red-600 mt-1">{errors.bookingDate}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="booking-time"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Select Time *
                    </label>
                    <div className="relative">
                      <Clock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="booking-time"
                        autoComplete="off"
                        disabled={submitting}
                        value={bookingTime}
                        onChange={(e) => setBookingTime(e.target.value)}
                        className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 ${
                          errors.bookingTime
                            ? 'border-red-400 focus:ring-red-500/20'
                            : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                        }`}
                        required
                      >
                        <option value="">Select time</option>
                        {BOOKING_TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                    {errors.bookingTime && (
                      <p className="text-xs text-red-600 mt-1">{errors.bookingTime}</p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="w-full mt-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-75 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {submitting && (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Confirming Booking...' : 'Confirm Booking'}</span>
                </button>

                {submitting && (
                  <p
                    role="status"
                    aria-live="polite"
                    className="text-xs text-center text-slate-500"
                  >
                    {slowNetworkNotice
                      ? 'Slow connection detected — still confirming your booking with server, please do not close.'
                      : 'Saving your booking securely... Please wait.'}
                  </p>
                )}
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
