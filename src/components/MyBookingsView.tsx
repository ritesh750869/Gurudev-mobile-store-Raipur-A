import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  LogIn,
  MapPin,
  Navigation,
  Phone as PhoneIcon,
  Smartphone,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import type { Booking, BookingStatus, Phone, UserProfile } from '../types/store';
import {
  canUserCancelBooking,
  formatDisplayDate,
  formatINR,
  resolveBookingDetails,
} from '../utils/bookingLogic';
import { DEFAULT_PHONES } from '../data/defaultPhones';
import { formatFirestoreUiError } from '../services/firebase';
import {
  STORE_LOCATION,
  buildStoreGoogleMapsDirectionsUrl,
} from '../data/storeLocation';
import { PhoneStudioImage } from './PhoneStudioImage';

interface MyBookingsViewProps {
  userProfile: UserProfile | null;
  bookings: Booking[];
  phones?: Phone[];
  loading: boolean;
  errorMessage?: string;
  onOpenAuth: () => void;
  onBrowsePhones: () => void;
  onCancelBooking: (bookingId: string) => Promise<void>;
}

function getStatusBadge(status: BookingStatus) {
  switch (status) {
    case 'Confirm Booking':
      return {
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: CheckCircle2,
      };
    case 'Out of Stock':
      return {
        classes: 'bg-red-50 text-red-700 border-red-200',
        icon: AlertCircle,
      };
    case 'Rejected':
      return {
        classes: 'bg-red-50 text-red-700 border-red-200',
        icon: XCircle,
      };
    case 'Cancelled':
      return {
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: Ban,
      };
    default:
      return {
        classes: 'bg-amber-50 text-amber-800 border-amber-200',
        icon: Clock,
      };
  }
}

export const MyBookingsView: React.FC<MyBookingsViewProps> = ({
  userProfile,
  bookings,
  phones = [],
  loading,
  errorMessage,
  onOpenAuth,
  onBrowsePhones,
  onCancelBooking,
}) => {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [storeLocationOpen, setStoreLocationOpen] = useState(false);

  const lookupPhones = useMemo(() => {
    const merged = [...phones];
    const seenIds = new Set(merged.map((p) => p.id));
    for (const defPhone of DEFAULT_PHONES) {
      if (!seenIds.has(defPhone.id)) {
        merged.push(defPhone);
      }
    }
    return merged;
  }, [phones]);

  const selectedBookingDetails = useMemo(() => {
    if (!selectedBookingId) return null;
    const found = bookings.find((b) => b.id === selectedBookingId);
    if (!found) return null;
    return resolveBookingDetails(
      found,
      lookupPhones,
      userProfile ? [userProfile] : []
    );
  }, [selectedBookingId, bookings, lookupPhones, userProfile]);

  if (!userProfile) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <UserIcon className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Sign in to view My Bookings
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
            Access your smartphone booking history, check approval status in real time, and manage or cancel upcoming store reservations.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Sign In with Google
          </button>
        </div>
      </section>
    );
  }

  const handleConfirmCancel = async (bookingId: string) => {
    setActionError('');
    setCancellingId(bookingId);
    try {
      await onCancelBooking(bookingId);
      setConfirmCancelId(null);
    } catch (err) {
      setActionError(formatFirestoreUiError(err));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
            <UserIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-blue-950">
              My Bookings
            </h1>
            <p className="text-sm text-slate-600">
              Your booking history · Signed in as {userProfile.fullName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBrowsePhones}
          className="px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          Book Another Phone
        </button>
      </div>

      {(actionError || errorMessage) && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium"
        >
          {actionError || errorMessage}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-slate-200 p-5 h-44 animate-pulse"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            <Smartphone className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            No bookings yet
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-sm mx-auto">
            Browse our latest smartphones and reserve your favorite model in seconds without any online payment.
          </p>
          <button
            type="button"
            onClick={onBrowsePhones}
            className="mt-5 px-6 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            Browse Phones
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {bookings.map((booking) => {
            const badge = getStatusBadge(booking.status);
            const StatusIcon = badge.icon;
            const cancellable = canUserCancelBooking(booking.status);
            const details = resolveBookingDetails(booking, lookupPhones, [userProfile]);

            return (
              <article
                key={booking.id}
                data-testid={`booking-card-${booking.id}`}
                onClick={() => setSelectedBookingId(booking.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedBookingId(booking.id);
                  }
                }}
                className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 hover:shadow-sm p-5 shadow-xs flex flex-col sm:flex-row gap-4 items-start transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <PhoneStudioImage
                  src={details.imageUrl}
                  alt={details.phoneName}
                  containerClassName="w-24 h-24 rounded-xl p-2 shrink-0"
                  iconSizeClass="w-8 h-8"
                  showFallbackTitle={false}
                />

                <div className="flex-1 min-w-0 w-full space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                        {details.brand}
                      </p>
                      <h2 className="font-display font-bold text-base text-slate-900">
                        {details.phoneName}
                      </h2>
                      <p className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                        {formatINR(details.price)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold shrink-0 ${badge.classes}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      {booking.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                    <div>
                      <span className="text-slate-400">RAM:</span>{' '}
                      <span className="font-semibold text-slate-800">{details.ram}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Storage:</span>{' '}
                      <span className="font-semibold text-slate-800">{details.storage}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400">Color:</span>{' '}
                      <span className="font-semibold text-slate-800">{details.color}</span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1 pt-0.5">
                    <p className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>Date:</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatDisplayDate(booking.bookingDate)}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>Time:</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {booking.bookingTime}
                      </span>
                    </p>
                    <p className="text-slate-500">
                      {booking.customerName} · {booking.mobileNumber}
                    </p>
                  </div>

                  {cancellable && (
                    <div
                      className="pt-2 flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmCancelId === booking.id ? (
                        <>
                          <button
                            type="button"
                            disabled={cancellingId === booking.id}
                            onClick={() => handleConfirmCancel(booking.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                          >
                            {cancellingId === booking.id
                              ? 'Cancelling...'
                              : 'Confirm Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium"
                          >
                            Keep Booking
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(booking.id)}
                          className="px-4 py-1.5 rounded-full border border-red-300 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors"
                        >
                          Cancel Booking
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Store Location Option directly below My Bookings */}
      <div
        id="store-location-section"
        className="mt-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setStoreLocationOpen((prev) => !prev)}
          aria-expanded={storeLocationOpen}
          aria-controls="store-location-details"
          className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-slate-900">
                Store Location
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click to view full store address and get directions on Google Maps
              </p>
            </div>
          </div>
          <span className="w-8 h-8 rounded-full border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
            {storeLocationOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {storeLocationOpen && (
          <div
            id="store-location-details"
            className="px-5 pb-5 pt-2 border-t border-slate-100 bg-slate-50/60"
          >
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  {STORE_LOCATION.name} · Pickup Address
                </p>
                <address className="not-italic text-sm text-slate-800 leading-relaxed font-medium">
                  {STORE_LOCATION.addressLines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </address>
              </div>

              <a
                href={buildStoreGoogleMapsDirectionsUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>Get Directions</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-85" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Unified Booking Detail Modal (Mobile & User Full Details) */}
      {selectedBookingDetails && (() => {
        const badge = getStatusBadge(selectedBookingDetails.booking.status);
        const StatusIcon = badge.icon;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-booking-detail-title"
            onClick={() => setSelectedBookingId(null)}
          >
            <div
              className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3">
                <div>
                  <h2
                    id="customer-booking-detail-title"
                    className="font-display text-lg font-bold text-slate-900"
                  >
                    Booking Details
                  </h2>
                  <p className="text-xs font-mono text-slate-500">
                    ID: {selectedBookingDetails.booking.id}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold ${badge.classes}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    {selectedBookingDetails.booking.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedBookingId(null)}
                    aria-label="Close booking details"
                    className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start bg-slate-50 rounded-2xl border border-slate-200/80 p-4">
                  <PhoneStudioImage
                    src={selectedBookingDetails.imageUrl}
                    alt={selectedBookingDetails.phoneName}
                    containerClassName="w-28 h-28 rounded-xl p-2 shrink-0"
                    iconSizeClass="w-8 h-8"
                    showFallbackTitle={false}
                  />
                  <div className="flex-1 w-full space-y-2">
                    <div className="text-center sm:text-left">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                        {selectedBookingDetails.brand}
                      </p>
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        {selectedBookingDetails.phoneName}
                      </h3>
                      <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatINR(selectedBookingDetails.price)}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                        <span className="text-slate-400 block text-[11px]">Model</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.modelName}
                        </span>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                        <span className="text-slate-400 block text-[11px]">Brand</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.brand}
                        </span>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                        <span className="text-slate-400 block text-[11px]">RAM</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.ram}
                        </span>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                        <span className="text-slate-400 block text-[11px]">Storage</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.storage}
                        </span>
                      </div>
                      <div className="col-span-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                        <span className="text-slate-400 block text-[11px]">Color</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.color}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5 text-sm">
                  <h4 className="font-display font-bold text-sm text-slate-900">
                    Customer & Pickup Slot Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <UserIcon className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <span className="text-slate-500 block">Customer Name</span>
                        <span className="font-semibold text-slate-900">
                          {selectedBookingDetails.customerName}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <PhoneIcon className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <span className="text-slate-500 block">Mobile Number</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {selectedBookingDetails.mobileNumber}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <span className="text-slate-500 block">Booking Date</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatDisplayDate(selectedBookingDetails.bookingDate)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <span className="text-slate-500 block">Booking Time</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {selectedBookingDetails.bookingTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};

