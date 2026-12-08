import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Search } from 'lucide-react';
import { BannerSlider } from './components/BannerSlider';
import { Header, type ActiveView } from './components/Header';
import { PhoneCard } from './components/PhoneCard';
import { DEFAULT_BANNERS, DEFAULT_PHONE_BRANDS } from './data/defaultBanners';
import { DEFAULT_PHONES } from './data/defaultPhones';
import {
  fetchPublicStorefrontSnapshot,
  hasPersistedFirebaseSessionHint,
  readCachedStorefrontMeta,
  writeCachedStorefrontMeta,
} from './services/publicCatalog';
import type {
  Banner,
  Booking,
  BookingFormInput,
  BookingStatus,
  DeletedAccountRecord,
  DeletedUserArchive,
  Phone,
  PhoneBrand,
  UserBlockRecord,
  UserProfile,
} from './types/store';
import {
  activeViewToPath,
  dedupeBrandNames,
  filterCustomerUsers,
  filterPhones,
  filterVisibleBookingsForAdmin,
  isUserCurrentlyBlocked,
  matchesPhoneBrand,
  pathToActiveView,
  sortStorefrontPhones,
} from './utils/bookingLogic';
import {
  PRIMARY_STORE_ADMIN_EMAIL,
  SECONDARY_ADMIN_PERSONAL_EMAIL,
  canSignInOnThisDevice,
  clearActiveDeviceLogin,
  clearDeviceLockAfterAccountDeletion,
  recordActiveDeviceLogin,
} from './utils/security';

const AboutView = lazy(() =>
  import('./components/AboutContactViews').then((m) => ({ default: m.AboutView }))
);
const ContactView = lazy(() =>
  import('./components/AboutContactViews').then((m) => ({ default: m.ContactView }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const BookingModal = lazy(() =>
  import('./components/BookingModal').then((m) => ({ default: m.BookingModal }))
);
const DeleteAccountModal = lazy(() =>
  import('./components/DeleteAccountModal').then((m) => ({ default: m.DeleteAccountModal }))
);
const MyBookingsView = lazy(() =>
  import('./components/MyBookingsView').then((m) => ({ default: m.MyBookingsView }))
);
const PhoneSpecsModal = lazy(() =>
  import('./components/PhoneSpecsModal').then((m) => ({ default: m.PhoneSpecsModal }))
);
const PrivacyPolicyView = lazy(() =>
  import('./components/PrivacyPolicyView').then((m) => ({ default: m.PrivacyPolicyView }))
);
const TermsConditionsView = lazy(() =>
  import('./components/TermsConditionsView').then((m) => ({ default: m.TermsConditionsView }))
);

type FirebaseServiceModule = typeof import('./services/firebase');
let firebaseServicePromise: Promise<FirebaseServiceModule> | null = null;
function loadFirebaseService(): Promise<FirebaseServiceModule> {
  if (!firebaseServicePromise) {
    firebaseServicePromise = import('./services/firebase');
  }
  return firebaseServicePromise;
}

const DEFAULT_BRAND_PLACEHOLDER_COUNT = 12;
const DEFAULT_PHONE_PLACEHOLDER_COUNT = 4;

export default function App() {
  const initialCachedMeta = useMemo(() => readCachedStorefrontMeta(), []);
  const [activeView, setActiveView] = useState<ActiveView>(() =>
    typeof window !== 'undefined' ? pathToActiveView(window.location.pathname) : 'home'
  );
  const [fbService, setFbService] = useState<FirebaseServiceModule | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Catalog & Banners state (hydrated immediately via cache + lightweight REST query)
  const [remotePhones, setRemotePhones] = useState<Phone[]>([]);
  const [hasRemoteCatalog, setHasRemoteCatalog] = useState(false);
  const [publicCatalogResolved, setPublicCatalogResolved] = useState(false);
  const [adminPhones, setAdminPhones] = useState<Phone[]>([]);
  const [phonesError, setPhonesError] = useState('');

  const [remoteBanners, setRemoteBanners] = useState<Banner[]>(
    () => initialCachedMeta?.banners || []
  );
  const [hasRemoteBanners, setHasRemoteBanners] = useState(
    () => Boolean(initialCachedMeta?.banners?.length)
  );
  const [adminBanners, setAdminBanners] = useState<Banner[]>([]);

  const [remoteBrands, setRemoteBrands] = useState<PhoneBrand[]>(
    () => initialCachedMeta?.brands || []
  );
  const [hasRemoteBrands, setHasRemoteBrands] = useState(
    () => Boolean(initialCachedMeta?.brands?.length)
  );
  const [adminBrands, setAdminBrands] = useState<PhoneBrand[]>([]);

  // Bookings & Users state
  const [userBookings, setUserBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState('');
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminUserBlocks, setAdminUserBlocks] = useState<UserBlockRecord[]>([]);
  const [adminDeletedUsers, setAdminDeletedUsers] = useState<DeletedUserArchive[]>([]);
  const [legacyAdminUids, setLegacyAdminUids] = useState<string[]>([]);
  const [adminError, setAdminError] = useState('');

  // Modals & Filters
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authIntent, setAuthIntent] = useState<'customer' | 'owner'>('customer');
  const [blockedAuthNotice, setBlockedAuthNotice] = useState<UserBlockRecord | null>(null);
  const [deletedAuthNotice, setDeletedAuthNotice] = useState<DeletedAccountRecord | null>(null);
  const [accountDeletedNotice, setAccountDeletedNotice] = useState(false);
  const [adminDeviceLimitNotice, setAdminDeviceLimitNotice] = useState(false);
  const [customerDeviceLimitNotice, setCustomerDeviceLimitNotice] = useState(false);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
  const [specsPhone, setSpecsPhone] = useState<Phone | null>(null);
  const [bookingPhone, setBookingPhone] = useState<Phone | null>(null);
  const [pendingBookPhone, setPendingBookPhone] = useState<Phone | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<
    'All' | 'Available' | 'Out of Stock'
  >('All');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const blockedNoticeActiveRef = useRef(false);
  const deletedNoticeActiveRef = useRef(false);
  const adminDeviceLimitActiveRef = useRef(false);
  const customerDeviceLimitActiveRef = useRef(false);

  const ensureFirebaseReady = useCallback(async (): Promise<FirebaseServiceModule> => {
    const mod = await loadFirebaseService();
    setFbService((prev) => prev || mod);
    return mod;
  }, []);

  // 0a. Lightweight public storefront REST fetch on boot (no Firebase SDK required for initial render)
  useEffect(() => {
    let active = true;
    void fetchPublicStorefrontSnapshot().then((snapshot) => {
      if (!active) return;
      if (snapshot) {
        if (snapshot.hasRemoteBanners) {
          setRemoteBanners(snapshot.banners);
          setHasRemoteBanners(true);
        }
        if (snapshot.hasRemoteBrands) {
          setRemoteBrands(snapshot.brands);
          setHasRemoteBrands(true);
        }
        if (snapshot.hasRemoteCatalog) {
          setRemotePhones(snapshot.phones);
          setHasRemoteCatalog(true);
        }
      }
      if (!snapshot || !snapshot.hasRemoteCatalog) {
        // Immediately fall back to live Firebase SDK if direct REST catalog query failed or returned empty
        void ensureFirebaseReady();
      }
      setPublicCatalogResolved(true);
    });
    return () => {
      active = false;
    };
  }, [ensureFirebaseReady]);

  // 0b. Load full Firebase SDK immediately for returning signed-in users or protected views,
  // or lazily on first user interaction for fresh anonymous visitors.
  useEffect(() => {
    if (fbService) return;
    let active = true;
    let triggered = false;

    const triggerLoad = () => {
      if (triggered || !active) return;
      triggered = true;
      void ensureFirebaseReady();
    };

    if (activeView === 'admin' || activeView === 'bookings') {
      triggerLoad();
      return () => {
        active = false;
      };
    }

    void hasPersistedFirebaseSessionHint().then((hasHint) => {
      if (!active) return;
      if (hasHint) {
        triggerLoad();
      }
    });

    const interactionEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
    ];
    for (const evt of interactionEvents) {
      window.addEventListener(evt, triggerLoad, { once: true, passive: true });
    }

    return () => {
      active = false;
      for (const evt of interactionEvents) {
        window.removeEventListener(evt, triggerLoad);
      }
    };
  }, [fbService, activeView, ensureFirebaseReady]);

  // 1. Auth state listener with full persistence hydration guard (attaches once Firebase loads)
  useEffect(() => {
    if (!fbService) return;
    let active = true;

    const clearSignedOutState = (options?: {
      preserveBlockedNotice?: boolean;
      preserveDeletedNotice?: boolean;
      preserveAdminDeviceLimitNotice?: boolean;
      preserveCustomerDeviceLimitNotice?: boolean;
    }) => {
      clearActiveDeviceLogin();
      setFirebaseUser(null);
      setUserProfile(null);
      setIsAdmin(false);
      setUserBookings([]);
      setBookingsLoading(false);
      setAdminBookings([]);
      setAdminUsers([]);
      setAdminUserBlocks([]);
      setAdminDeletedUsers([]);
      setLegacyAdminUids([]);
      setAdminPhones([]);
      setAdminBanners([]);
      setAdminBrands([]);
      setBookingsError('');
      setAdminError('');
      if (!options?.preserveBlockedNotice) {
        setBlockedAuthNotice(null);
      }
      if (!options?.preserveDeletedNotice) {
        setDeletedAuthNotice(null);
      }
      if (!options?.preserveAdminDeviceLimitNotice) {
        setAdminDeviceLimitNotice(false);
      }
      if (!options?.preserveCustomerDeviceLimitNotice) {
        setCustomerDeviceLimitNotice(false);
      }
      setAuthReady(true);
    };

    const applyAuthenticatedUser = async (user: User) => {
      if (fbService.isAccountDeletionInProgress()) {
        return;
      }

      const fallbackProfile = fbService.buildUserProfileFromAuth(user);
      const adminStatus = fbService.isOwnerAdminUser(user);

      const deviceCheck = canSignInOnThisDevice(null, user.email);
      if (!deviceCheck.allowed) {
        customerDeviceLimitActiveRef.current = true;
        setCustomerDeviceLimitNotice(true);
        if (deviceCheck.reason === 'device-bound' && !fbService.isGoogleSignInAttemptInProgress()) {
          void fbService.signOut(fbService.auth).catch(() => {});
        }
        clearSignedOutState({ preserveCustomerDeviceLimitNotice: true });
        setAuthModalOpen(true);
        return;
      }

      if (adminStatus) {
        try {
          await fbService.claimAdminDeviceSession(user);
        } catch (err) {
          if (!active) return;
          if (err instanceof fbService.AdminDeviceLimitExceededError) {
            adminDeviceLimitActiveRef.current = true;
            setAdminDeviceLimitNotice(true);
            if (!fbService.isGoogleSignInAttemptInProgress()) {
              await fbService.signOut(fbService.auth).catch(() => {});
            }
            if (!active) return;
            clearSignedOutState({ preserveAdminDeviceLimitNotice: true });
            setActiveView((prev) => (prev === 'admin' ? 'home' : prev));
            setAuthModalOpen(true);
            return;
          }
          if (!fbService.isGoogleSignInAttemptInProgress()) {
            await fbService.signOut(fbService.auth).catch(() => {});
          }
          if (!active) return;
          clearSignedOutState();
          setActiveView((prev) => (prev === 'admin' ? 'home' : prev));
          setAuthModalOpen(true);
          return;
        }
        if (!active) return;
      }

      if (!adminStatus) {
        const [deletedRecord, blockRecord] = await Promise.all([
          fbService.fetchDeletedAccountStatus(user.email),
          fbService.fetchUserBlockStatus(user.uid),
        ]);
        if (!active) return;
        if (deletedRecord) {
          deletedNoticeActiveRef.current = true;
          clearDeviceLockAfterAccountDeletion();
          setDeletedAuthNotice(deletedRecord);
          setAccountDeletedNotice(false);
          if (!fbService.isGoogleSignInAttemptInProgress()) {
            await fbService.deleteUser(user).catch(async () => {
              await fbService.signOut(fbService.auth).catch(() => {});
            });
            await fbService.signOut(fbService.auth).catch(() => {});
          }
          if (!active) return;
          clearSignedOutState({ preserveDeletedNotice: true });
          setBookingPhone(null);
          setPendingBookPhone(null);
          setDeleteAccountModalOpen(false);
          setActiveView((prev) =>
            prev === 'admin' || prev === 'bookings' ? 'home' : prev
          );
          setAuthIntent('customer');
          setAuthModalOpen(true);
          return;
        }
        if (blockRecord && isUserCurrentlyBlocked(blockRecord)) {
          blockedNoticeActiveRef.current = true;
          setBlockedAuthNotice(blockRecord);
          await fbService.signOut(fbService.auth).catch(() => {});
          if (!active) return;
          clearSignedOutState({ preserveBlockedNotice: true });
          setBookingPhone(null);
          setPendingBookPhone(null);
          setDeleteAccountModalOpen(false);
          setActiveView((prev) =>
            prev === 'admin' || prev === 'bookings' ? 'home' : prev
          );
          setAuthIntent('customer');
          setAuthModalOpen(true);
          return;
        }

        // Enforce Firebase backend 1-device-to-1-Gmail binding for normal customers
        try {
          await fbService.claimCustomerDeviceBinding(user);
        } catch (err) {
          if (!active) return;
          if (err instanceof fbService.DeviceAlreadyLoggedInError) {
            customerDeviceLimitActiveRef.current = true;
            setCustomerDeviceLimitNotice(true);
            if (!fbService.isGoogleSignInAttemptInProgress()) {
              await fbService.signOut(fbService.auth).catch(() => {});
            }
            if (!active) return;
            clearSignedOutState({ preserveCustomerDeviceLimitNotice: true });
            setBookingPhone(null);
            setPendingBookPhone(null);
            setDeleteAccountModalOpen(false);
            setActiveView((prev) =>
              prev === 'admin' || prev === 'bookings' ? 'home' : prev
            );
            setAuthIntent('customer');
            setAuthModalOpen(true);
            return;
          }
        }
        if (!active) return;
      }

      blockedNoticeActiveRef.current = false;
      deletedNoticeActiveRef.current = false;
      adminDeviceLimitActiveRef.current = false;
      customerDeviceLimitActiveRef.current = false;
      setBlockedAuthNotice(null);
      setDeletedAuthNotice(null);
      setAdminDeviceLimitNotice(false);
      setCustomerDeviceLimitNotice(false);
      recordActiveDeviceLogin(user);

      // Immediately establish signed-in UI state so users never appear logged out
      setFirebaseUser(user);
      setUserProfile((prev) =>
        prev && prev.uid === user.uid ? prev : fallbackProfile
      );
      setIsAdmin(adminStatus);
      if (!adminStatus) {
        setAdminBookings([]);
        setAdminUsers([]);
        setAdminUserBlocks([]);
        setAdminDeletedUsers([]);
        setLegacyAdminUids([]);
        setAdminPhones([]);
        setAdminBanners([]);
        setAdminBrands([]);
        setAdminError('');
        setActiveView((prev) => (prev === 'admin' ? 'home' : prev));
      }
      setAuthReady(true);

      // Warm booking rate-limit cache in the background so submitting a booking takes 1 RTT
      void fbService.prefetchBookingRateLimit(user.uid).catch(() => {});

      if (!adminStatus) {
        await fbService.claimRestoredAccountIfAny(user).catch(() => false);
      }

      try {
        const profile = await fbService.syncUserProfile(user, undefined, { skipPreChecks: true });
        if (active && fbService.auth.currentUser?.uid === user.uid) {
          setUserProfile(profile);
        }
      } catch (err) {
        if (!import.meta.env?.PROD) {
          console.warn('Profile sync warning (session preserved):', err);
        }
      }

      if (adminStatus) {
        try {
          await Promise.all([
            fbService.seedDefaultPhonesIfEmpty(),
            fbService.seedDefaultBannersIfEmpty(),
            fbService.seedDefaultPhoneBrandsIfEmpty(),
          ]);
        } catch (err) {
          if (active) {
            setAdminError(fbService.formatFirestoreUiError(err));
          }
        }
      }
    };

    const unsub = fbService.onAuthStateChanged(fbService.auth, async (user) => {
      if (!active) return;
      if (!user) {
        await fbService.auth.authStateReady();
        if (!active) return;
        if (fbService.auth.currentUser) {
          await applyAuthenticatedUser(fbService.auth.currentUser);
          return;
        }
        clearSignedOutState({
          preserveBlockedNotice: blockedNoticeActiveRef.current,
          preserveDeletedNotice: deletedNoticeActiveRef.current,
          preserveAdminDeviceLimitNotice: adminDeviceLimitActiveRef.current,
          preserveCustomerDeviceLimitNotice: customerDeviceLimitActiveRef.current,
        });
        return;
      }
      await applyAuthenticatedUser(user);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [fbService]);

  // 2. Real-time public published phones, banners & brands subscriptions (attaches once Firebase loads)
  useEffect(() => {
    if (!fbService) return;
    let active = true;
    let unsubPhones: (() => void) | undefined;
    let unsubBanners: (() => void) | undefined;
    let unsubBrands: (() => void) | undefined;

    const timeoutPromise = new Promise<void>((resolve) => {
      setTimeout(resolve, 3000);
    });

    void Promise.race([fbService.waitForInitialConnectionProbe(), timeoutPromise]).then(() => {
      if (!active) return;

      unsubPhones = fbService.subscribePublishedPhones(
        (phones, hasDocs) => {
          setRemotePhones(phones);
          setHasRemoteCatalog(hasDocs);
          setPublicCatalogResolved(true);
          setPhonesError('');
          if (hasDocs) {
            const existing = readCachedStorefrontMeta();
            writeCachedStorefrontMeta({
              ...existing,
              phoneCount: phones.length,
            });
          }
        },
        (err) => {
          setPublicCatalogResolved(true);
          setPhonesError(fbService.formatFirestoreUiError(err));
        }
      );
      unsubBanners = fbService.subscribeActiveBanners(
        (banners, hasDocs) => {
          setRemoteBanners(banners);
          setHasRemoteBanners(hasDocs);
          if (hasDocs) {
            const existing = readCachedStorefrontMeta();
            writeCachedStorefrontMeta({
              ...existing,
              banners,
            });
          }
        },
        () => {
          // Keep DEFAULT_BANNERS fallback quietly if banners collection cannot be read
        }
      );
      unsubBrands = fbService.subscribeActivePhoneBrands(
        (brandsList, hasDocs) => {
          setRemoteBrands(brandsList);
          setHasRemoteBrands(hasDocs);
          setPublicCatalogResolved(true);
          if (hasDocs) {
            const existing = readCachedStorefrontMeta();
            writeCachedStorefrontMeta({
              ...existing,
              brands: brandsList,
            });
          }
        },
        () => {
          setPublicCatalogResolved(true);
        }
      );
    });

    return () => {
      active = false;
      unsubPhones?.();
      unsubBanners?.();
      unsubBrands?.();
    };
  }, [fbService]);

  // 3. Authenticated user bookings subscription
  useEffect(() => {
    if (!fbService || !authReady || !firebaseUser) {
      setUserBookings([]);
      return;
    }
    let active = true;
    let unsub: (() => void) | undefined;
    setUserBookings([]);
    setBookingsLoading(true);
    setBookingsError('');

    void fbService.ensureBookingCutoffMs().then((cutoffMs) => {
      if (!active) return;
      unsub = fbService.subscribeUserBookings(
        firebaseUser.uid,
        (list) => {
          setUserBookings(list);
          setBookingsError('');
          setBookingsLoading(false);
        },
        (err) => {
          setBookingsError(fbService.formatFirestoreUiError(err));
          setBookingsLoading(false);
        },
        cutoffMs
      );
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, [fbService, authReady, firebaseUser]);

  // 3b. Real-time block enforcement for active customer sessions
  useEffect(() => {
    if (!fbService || !authReady || !firebaseUser || isAdmin) {
      return;
    }
    let active = true;
    const unsub = fbService.subscribeUserBlockStatus(
      firebaseUser.uid,
      (blockRecord) => {
        if (!active || fbService.isAccountDeletionInProgress()) return;
        if (blockRecord && isUserCurrentlyBlocked(blockRecord)) {
          blockedNoticeActiveRef.current = true;
          clearActiveDeviceLogin();
          setBlockedAuthNotice(blockRecord);
          setFirebaseUser(null);
          setUserProfile(null);
          setIsAdmin(false);
          setUserBookings([]);
          setBookingsLoading(false);
          setBookingPhone(null);
          setPendingBookPhone(null);
          setDeleteAccountModalOpen(false);
          setActiveView((prev) =>
            prev === 'admin' || prev === 'bookings' ? 'home' : prev
          );
          setAuthIntent('customer');
          setAuthModalOpen(true);
          void fbService.signOut(fbService.auth).catch(() => {});
        }
      },
      () => {
        // Ignore transient offline listener warnings for customer block watch
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [fbService, authReady, firebaseUser, isAdmin]);

  // 3c. Real-time deleted-account enforcement for active customer sessions
  useEffect(() => {
    if (!fbService || !authReady || !firebaseUser || isAdmin || !firebaseUser.email) {
      return;
    }
    let active = true;
    const unsub = fbService.subscribeDeletedAccountStatus(
      firebaseUser.email,
      (deletedRecord) => {
        if (!active || fbService.isAccountDeletionInProgress()) return;
        if (deletedRecord) {
          deletedNoticeActiveRef.current = true;
          clearDeviceLockAfterAccountDeletion();
          setDeletedAuthNotice(deletedRecord);
          setAccountDeletedNotice(false);
          setFirebaseUser(null);
          setUserProfile(null);
          setIsAdmin(false);
          setUserBookings([]);
          setBookingsLoading(false);
          setBookingPhone(null);
          setPendingBookPhone(null);
          setDeleteAccountModalOpen(false);
          setActiveView((prev) =>
            prev === 'admin' || prev === 'bookings' ? 'home' : prev
          );
          setAuthIntent('customer');
          setAuthModalOpen(true);
          void fbService.signOut(fbService.auth).catch(() => {});
        }
      },
      () => {
        // Ignore transient offline listener warnings for deleted-account watch
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [fbService, authReady, firebaseUser, isAdmin]);

  // 4. Owner-only real-time subscriptions
  useEffect(() => {
    if (!fbService || !authReady || !firebaseUser || !isAdmin) {
      setAdminBookings([]);
      setAdminUsers([]);
      setAdminUserBlocks([]);
      setAdminDeletedUsers([]);
      setLegacyAdminUids([]);
      setAdminPhones([]);
      setAdminBanners([]);
      setAdminBrands([]);
      setAdminError('');
      return;
    }
    let active = true;
    let unsubBookings: (() => void) | undefined;
    setAdminError('');
    const handleAdminSubError = (err: Error) => {
      setAdminError(fbService.formatFirestoreUiError(err));
    };
    void fbService.reconcileLegacyAdminAccess().then((uids) => {
      if (active) {
        setLegacyAdminUids(uids);
      }
    });
    const unsubPhones = fbService.subscribeAllPhones(setAdminPhones, handleAdminSubError);
    const unsubBanners = fbService.subscribeAllBanners(setAdminBanners, handleAdminSubError);
    const unsubBrands = fbService.subscribeAllPhoneBrands(setAdminBrands, handleAdminSubError);
    const unsubUsers = fbService.subscribeAllUsers(setAdminUsers, handleAdminSubError);
    const unsubUserBlocks = fbService.subscribeAllUserBlocks(
      setAdminUserBlocks,
      handleAdminSubError
    );
    const unsubDeletedUsers = fbService.subscribeDeletedUserArchives(
      setAdminDeletedUsers,
      handleAdminSubError
    );

    void fbService.ensureBookingCutoffMs().then(async (cutoffMs) => {
      if (!active) return;
      await fbService.purgeLegacyBookingsBeforeCutoff(cutoffMs);
      if (!active) return;
      void fbService.reconcileLegacyAcceptedBookings(cutoffMs);
      unsubBookings = fbService.subscribeAllBookings(
        setAdminBookings,
        handleAdminSubError,
        cutoffMs
      );
    });

    return () => {
      active = false;
      unsubPhones();
      unsubBanners();
      unsubBrands();
      unsubBookings?.();
      unsubUsers();
      unsubUserBlocks();
      unsubDeletedUsers();
    };
  }, [fbService, authReady, firebaseUser, isAdmin]);

  const visibleAdminBookings = useMemo(
    () => filterVisibleBookingsForAdmin(adminBookings, legacyAdminUids),
    [adminBookings, legacyAdminUids]
  );

  const visibleAdminUsers = useMemo(
    () => filterCustomerUsers(adminUsers, PRIMARY_STORE_ADMIN_EMAIL, SECONDARY_ADMIN_PERSONAL_EMAIL),
    [adminUsers]
  );

  // If Firestore has published phones (or admin deleted/unpublished all), prefer remote;
  // show deterministic DEFAULT_PHONES only when Firestore has 0 documents at all.
  const storefrontPhones = useMemo(() => {
    const source = hasRemoteCatalog ? remotePhones : DEFAULT_PHONES;
    return sortStorefrontPhones(source);
  }, [hasRemoteCatalog, remotePhones]);

  const storefrontBanners = useMemo(() => {
    if (hasRemoteBanners) return remoteBanners;
    return DEFAULT_BANNERS;
  }, [hasRemoteBanners, remoteBanners]);

  const storefrontBrands = useMemo(() => {
    if (hasRemoteBrands) return remoteBrands;
    return DEFAULT_PHONE_BRANDS;
  }, [hasRemoteBrands, remoteBrands]);

  const showBrandSkeletons = !hasRemoteBrands && !publicCatalogResolved;
  const showPhoneSkeletons = !hasRemoteCatalog && !publicCatalogResolved;
  const phonePlaceholderCount =
    initialCachedMeta?.phoneCount && initialCachedMeta.phoneCount > 0
      ? Math.min(initialCachedMeta.phoneCount, 8)
      : DEFAULT_PHONE_PLACEHOLDER_COUNT;

  const brands = useMemo(() => {
    return ['All', ...dedupeBrandNames(storefrontPhones.map((p) => p.brand))];
  }, [storefrontPhones]);

  const filteredPhones = useMemo(
    () =>
      filterPhones(storefrontPhones, {
        searchQuery,
        brand: brandFilter,
        availability: availabilityFilter,
        onlyPublished: true,
      }),
    [storefrontPhones, searchQuery, brandFilter, availabilityFilter]
  );

  const publishedHomePhones = useMemo(
    () => storefrontPhones.filter((p) => p.published),
    [storefrontPhones]
  );

  const homeFilteredPhones = useMemo(() => {
    if (brandFilter === 'All') return publishedHomePhones;
    return publishedHomePhones.filter((p) => matchesPhoneBrand(p.brand, brandFilter));
  }, [publishedHomePhones, brandFilter]);

  const phonesSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (authReady && activeView === 'admin' && !isAdmin) {
      setActiveView('home');
      try {
        if (typeof window !== 'undefined' && window.location.pathname !== '/') {
          window.history.replaceState({ view: 'home' }, '', '/');
        }
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    }
  }, [authReady, activeView, isAdmin]);

  // Keep browser URL pathname synchronized with activeView for direct URL access, refresh, and Back/Forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setActiveView(pathToActiveView(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Wait for authReady before rewriting /admin so authorized admins refreshing /admin stay on /admin
    if (activeView === 'admin' && !authReady) return;
    const targetPath = activeViewToPath(activeView);
    const currentNormalized = window.location.pathname.replace(/\/+$/, '') || '/';
    if (currentNormalized !== targetPath) {
      try {
        window.history.pushState({ view: activeView }, '', targetPath);
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    }
  }, [activeView, authReady]);

  const handleNavigate = useCallback((view: ActiveView) => {
    if (view === 'home') {
      setBrandFilter('All');
    }
    setActiveView(view);
  }, []);

  const handleBannerAction = (banner: Banner) => {
    const titleLower = banner.title.trim().toLowerCase();
    const ctaLower = (banner.ctaLabel || '').toLowerCase();
    const wantsBrowse =
      ctaLower.includes('explore') ||
      ctaLower.includes('browse') ||
      ctaLower.includes('view');

    if (!wantsBrowse) {
      const matchedPhone = publishedHomePhones.find(
        (p) =>
          p.name.toLowerCase().includes(titleLower) ||
          titleLower.includes(p.name.toLowerCase())
      );
      if (matchedPhone && matchedPhone.status === 'Available') {
        setSpecsPhone(matchedPhone);
        return;
      }
    }

    if (banner.targetBrand) {
      const hasBrandPhones = publishedHomePhones.some((p) =>
        matchesPhoneBrand(p.brand, banner.targetBrand)
      );
      setBrandFilter(hasBrandPhones ? banner.targetBrand : 'All');
      phonesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setBrandFilter('All');
      setActiveView('phones');
    }
  };

  const handleBookClick = (phone: Phone) => {
    if (phone.status !== 'Available') return;
    void ensureFirebaseReady();
    if (!firebaseUser) {
      setPendingBookPhone(phone);
      setAuthIntent('customer');
      setAuthModalOpen(true);
      return;
    }
    setBookingPhone(phone);
  };

  const handleAuthSuccess = (loggedInAsOwner: boolean) => {
    blockedNoticeActiveRef.current = false;
    deletedNoticeActiveRef.current = false;
    adminDeviceLimitActiveRef.current = false;
    customerDeviceLimitActiveRef.current = false;
    setBlockedAuthNotice(null);
    setDeletedAuthNotice(null);
    setAccountDeletedNotice(false);
    setAdminDeviceLimitNotice(false);
    setCustomerDeviceLimitNotice(false);
    void ensureFirebaseReady().then((fb) => {
      const currentUser = fb.auth.currentUser;
      if (currentUser) {
        const adminStatus = fb.isOwnerAdminUser(currentUser);
        setFirebaseUser(currentUser);
        setUserProfile((prev) =>
          prev && prev.uid === currentUser.uid
            ? prev
            : fb.buildUserProfileFromAuth(currentUser)
        );
        setIsAdmin(adminStatus);
        if (!adminStatus) {
          setAdminBookings([]);
          setAdminUsers([]);
          setAdminUserBlocks([]);
          setAdminDeletedUsers([]);
          setLegacyAdminUids([]);
          setAdminPhones([]);
          setAdminBanners([]);
          setAdminBrands([]);
          setAdminError('');
          setActiveView((prev) => (prev === 'admin' ? 'home' : prev));
        }
        setAuthReady(true);
      }
    });

    if (authIntent === 'owner' && loggedInAsOwner) {
      setActiveView('admin');
      setPendingBookPhone(null);
      return;
    }
    if (pendingBookPhone) {
      setBookingPhone(pendingBookPhone);
      setPendingBookPhone(null);
    }
  };

  const handleCreateBooking = async (
    phone: Phone,
    form: BookingFormInput,
    options?: { bookingId?: string }
  ): Promise<Booking> => {
    const fb = await ensureFirebaseReady();
    const activeUser = firebaseUser || fb.auth.currentUser;
    if (!activeUser) {
      throw new Error('You must be signed in to confirm a booking.');
    }
    const created = await fb.createBookingDoc(activeUser.uid, phone, form, options);

    setUserBookings((prev) => [
      created,
      ...prev.filter((b) => b.id !== created.id),
    ]);
    if (isAdmin) {
      setAdminBookings((prev) => [
        created,
        ...prev.filter((b) => b.id !== created.id),
      ]);
    }

    // Sync changed customer name / mobile in background so the booking success state appears immediately
    const trimmedName = form.customerName.trim();
    const trimmedPhone = form.mobileNumber.trim();
    const needsProfileUpdate =
      !isAdmin &&
      (userProfile?.fullName !== trimmedName ||
        userProfile?.phoneNumber !== trimmedPhone);

    if (needsProfileUpdate) {
      const targetUser = activeUser;
      void fb
        .syncUserProfile(
          targetUser,
          {
            fullName: trimmedName,
            phoneNumber: trimmedPhone,
          },
          { skipPreChecks: true }
        )
        .then((updatedProfile) => {
          if (fb.auth.currentUser?.uid === targetUser.uid) {
            setUserProfile(updatedProfile);
          }
        })
        .catch((profileErr) => {
          if (!import.meta.env?.PROD) {
            console.warn('Could not sync profile after booking:', profileErr);
          }
        });
    }

    return created;
  };

  const handleCancelBooking = async (bookingId: string) => {
    const fb = await ensureFirebaseReady();
    await fb.updateBookingStatusDoc(bookingId, 'Cancelled');
  };

  const handleOpenSearch = () => {
    setActiveView('phones');
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);
  };

  const handleLogout = async () => {
    blockedNoticeActiveRef.current = false;
    deletedNoticeActiveRef.current = false;
    adminDeviceLimitActiveRef.current = false;
    customerDeviceLimitActiveRef.current = false;
    setBlockedAuthNotice(null);
    setDeletedAuthNotice(null);
    setAccountDeletedNotice(false);
    setAdminDeviceLimitNotice(false);
    setCustomerDeviceLimitNotice(false);
    const fb = await ensureFirebaseReady();
    await fb.logoutUser();
    if (activeView === 'admin' || activeView === 'bookings') {
      setActiveView('home');
    }
  };

  const handleConfirmDeleteAccount = async () => {
    const fb = await ensureFirebaseReady();
    await fb.deleteCurrentUserAccount();
    blockedNoticeActiveRef.current = false;
    deletedNoticeActiveRef.current = false;
    setBlockedAuthNotice(null);
    setDeletedAuthNotice(null);
    setFirebaseUser(null);
    setUserProfile(null);
    setIsAdmin(false);
    setUserBookings([]);
    setBookingsLoading(false);
    setAdminBookings([]);
    setAdminUsers([]);
    setAdminUserBlocks([]);
    setAdminDeletedUsers([]);
    setLegacyAdminUids([]);
    setAdminPhones([]);
    setAdminBanners([]);
    setAdminBrands([]);
    setBookingsError('');
    setAdminError('');
    setSpecsPhone(null);
    setBookingPhone(null);
    setPendingBookPhone(null);
    setDeleteAccountModalOpen(false);
    setActiveView('home');
    setAccountDeletedNotice(true);
    setAuthIntent('customer');
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        userProfile={userProfile}
        isAdmin={isAdmin}
        bookingsCount={userBookings.filter((b) => b.status === 'Pending' || b.status === 'Confirm Booking').length}
        onOpenAuth={() => {
          void ensureFirebaseReady();
          setPendingBookPhone(null);
          blockedNoticeActiveRef.current = false;
          deletedNoticeActiveRef.current = false;
          adminDeviceLimitActiveRef.current = false;
          customerDeviceLimitActiveRef.current = false;
          setBlockedAuthNotice(null);
          setDeletedAuthNotice(null);
          setAccountDeletedNotice(false);
          setAdminDeviceLimitNotice(false);
          setCustomerDeviceLimitNotice(false);
          setAuthIntent('customer');
          setAuthModalOpen(true);
        }}
        onOpenSearch={handleOpenSearch}
        onLogout={handleLogout}
        onOpenDeleteAccount={() => {
          void ensureFirebaseReady();
          setDeleteAccountModalOpen(true);
        }}
      />

      <main className="flex-1">
        {/* HOME VIEW */}
        {activeView === 'home' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-7">
            <h1 className="sr-only">
              Gurudev Mobile Store — Mobile Phone Booking
            </h1>
            {/* Auto-Rotating Top Hero Banner Slider */}
            <BannerSlider
              banners={storefrontBanners}
              onBannerAction={handleBannerAction}
            />

            {/* ALL BRANDS SECTION */}
            <section aria-labelledby="all-brands-heading" className="space-y-3.5">
              <div className="bg-[#EEF4FF] border border-blue-200/80 rounded-xl overflow-hidden flex items-center justify-between pr-4 shadow-2xs">
                <div className="flex items-stretch">
                  <div className="bg-gradient-to-r from-[#072B84] to-[#0B4FDE] text-white px-5 py-2.5 pr-8 flex items-center [clip-path:polygon(0_0,100%_0,calc(100%-14px)_100%,0_100%)]">
                    <h2
                      id="all-brands-heading"
                      className="font-display text-base sm:text-xl font-bold tracking-tight whitespace-nowrap"
                    >
                      All Brands
                    </h2>
                  </div>
                  <div
                    aria-hidden="true"
                    className="hidden sm:flex items-stretch -ml-2"
                  >
                    <span className="w-2.5 bg-[#0B4FDE]/80 -skew-x-18 mx-0.5" />
                    <span className="w-2 bg-[#3B82F6]/65 -skew-x-18 mx-0.5" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2.5">
                {showBrandSkeletons
                  ? Array.from({ length: DEFAULT_BRAND_PLACEHOLDER_COUNT }).map((_, i) => (
                      <div
                        key={`brand-sk-${i}`}
                        aria-hidden="true"
                        className="h-[66px] rounded-xl border border-blue-100/80 bg-white px-2 py-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs"
                      >
                        <span className="h-5 w-14 rounded bg-slate-100" />
                        <span className="h-3 w-10 rounded bg-slate-100" />
                      </div>
                    ))
                  : storefrontBrands.map((tile) => {
                      const isSelected =
                        brandFilter !== 'All' &&
                        matchesPhoneBrand(tile.name, brandFilter);
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setBrandFilter((prev) =>
                              prev !== 'All' && matchesPhoneBrand(tile.name, prev)
                                ? 'All'
                                : tile.name
                            );
                            setTimeout(() => {
                              phonesSectionRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'nearest',
                              });
                            }, 40);
                          }}
                          className={`group h-[66px] rounded-xl border px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all hover:-translate-y-0.5 ${
                            isSelected
                              ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-600/20 shadow-sm'
                              : 'bg-white border-blue-100/90 hover:border-blue-400 shadow-2xs hover:shadow-sm'
                          }`}
                        >
                          <span
                            className="h-7 flex items-center justify-center font-display font-extrabold text-sm tracking-tight leading-none select-none"
                            style={{ color: tile.accentColor }}
                          >
                            {tile.name.toLowerCase() === 'apple' ? (
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                aria-hidden="true"
                                className="w-5 h-5"
                              >
                                <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                              </svg>
                            ) : (
                              tile.mark
                            )}
                          </span>
                          <span
                            className={`h-4 leading-4 text-[11px] font-semibold truncate max-w-full ${
                              isSelected
                                ? 'text-[#0B46C8]'
                                : 'text-slate-800 group-hover:text-[#0B46C8]'
                            }`}
                          >
                            {tile.name}
                          </span>
                        </button>
                      );
                    })}
              </div>
            </section>

            {/* ALL PHONES / FILTERED BRAND PHONES SECTION */}
            <section
              ref={phonesSectionRef}
              aria-labelledby="all-phones-heading"
              className="space-y-4"
            >
              <div className="bg-[#EEF4FF] border border-blue-200/80 rounded-xl overflow-hidden flex items-center justify-between pr-4 shadow-2xs">
                <div className="flex items-stretch">
                  <div className="bg-gradient-to-r from-[#072B84] to-[#0B4FDE] text-white px-5 py-2.5 pr-8 flex items-center [clip-path:polygon(0_0,100%_0,calc(100%-14px)_100%,0_100%)]">
                    <h2
                      id="all-phones-heading"
                      className="font-display text-base sm:text-xl font-bold tracking-tight whitespace-nowrap"
                    >
                      {brandFilter === 'All' ? 'All Phones' : `${brandFilter} Phones`}
                    </h2>
                  </div>
                  <div
                    aria-hidden="true"
                    className="hidden sm:flex items-stretch -ml-2"
                  >
                    <span className="w-2.5 bg-[#0B4FDE]/80 -skew-x-18 mx-0.5" />
                    <span className="w-2 bg-[#3B82F6]/65 -skew-x-18 mx-0.5" />
                  </div>
                </div>

                {brandFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setBrandFilter('All')}
                    className="text-xs font-semibold px-3.5 py-2 min-h-[36px] rounded-full bg-white border border-blue-200 text-[#0B46C8] hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Show All
                  </button>
                )}
              </div>

              {phonesError && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
                  Showing default catalog preview ({phonesError}).
                </div>
              )}

              {showPhoneSkeletons ? (
                <div
                  aria-hidden="true"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
                >
                  {Array.from({ length: phonePlaceholderCount }).map((_, i) => (
                    <div
                      key={`phone-sk-${i}`}
                      className="bg-white rounded-2xl border border-blue-100/90 shadow-xs p-4 flex flex-col items-center text-center"
                    >
                      <div className="w-full aspect-[4/3] rounded-xl bg-[#E8EFF9] mb-3" />
                      <div className="w-full flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1 flex flex-col items-center">
                          <div className="h-6 w-3/4 rounded bg-slate-100" />
                          <div className="h-7 w-1/2 rounded bg-blue-50" />
                        </div>
                        <div className="w-full space-y-2 pt-0.5">
                          <div className="w-full min-h-[44px] rounded-full bg-slate-100" />
                          <div className="w-full min-h-[44px] rounded-full bg-blue-100" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : homeFilteredPhones.length === 0 ? (
                <div className="bg-white rounded-2xl border border-blue-100 p-10 text-center space-y-3">
                  <p className="font-display font-bold text-base text-slate-900">
                    No {brandFilter} phones available right now
                  </p>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Select another brand above or view all available smartphones.
                  </p>
                  <button
                    type="button"
                    onClick={() => setBrandFilter('All')}
                    className="px-5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    Show All Phones
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                  {homeFilteredPhones.map((phone, idx) => (
                    <PhoneCard
                      key={phone.id}
                      phone={phone}
                      priority={idx < 4}
                      onBook={handleBookClick}
                      onViewSpecs={setSpecsPhone}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* PHONES CATALOG VIEW */}
        {activeView === 'phones' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-bold text-slate-900">
                  Browse All Mobile Phones
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Compare full specifications and book your phone instantly with zero online payment
                </p>
              </div>

              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search model, brand, processor..."
                  aria-label="Search mobile phones"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by brand">
                {brands.map((brand) => {
                  const isActiveBrand =
                    brand === 'All'
                      ? brandFilter === 'All'
                      : brandFilter !== 'All' && matchesPhoneBrand(brand, brandFilter);
                  return (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => setBrandFilter(brand)}
                      className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isActiveBrand
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {brand}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="Filter by stock availability">
                {(['All', 'Available', 'Out of Stock'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setAvailabilityFilter(status)}
                    className={`px-3 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      availabilityFilter === status
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredPhones.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
                <p className="font-display font-bold text-lg text-slate-900">
                  No phones match your filters
                </p>
                <p className="text-sm text-slate-600">
                  Try clearing your search query or selecting a different brand.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setBrandFilter('All');
                    setAvailabilityFilter('All');
                  }}
                  className="px-5 py-2.5 rounded-full bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {filteredPhones.map((phone, idx) => (
                  <PhoneCard
                    key={phone.id}
                    phone={phone}
                    priority={idx < 4}
                    onBook={handleBookClick}
                    onViewSpecs={setSpecsPhone}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* LAZY-LOADED SECONDARY VIEWS */}
        <Suspense
          fallback={
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-3 border-blue-200 border-t-blue-600 animate-spin" aria-label="Loading view" />
            </div>
          }
        >
          {/* MY BOOKINGS VIEW */}
          {activeView === 'bookings' && (
            <MyBookingsView
              userProfile={userProfile}
              bookings={userBookings}
              phones={storefrontPhones}
              loading={bookingsLoading}
              errorMessage={bookingsError}
              onOpenAuth={() => {
                setAccountDeletedNotice(false);
                setAuthIntent('customer');
                setAuthModalOpen(true);
              }}
              onBrowsePhones={() => setActiveView('phones')}
              onCancelBooking={handleCancelBooking}
            />
          )}

          {/* ABOUT VIEW */}
          {activeView === 'about' && (
            <AboutView onBrowsePhones={() => setActiveView('phones')} />
          )}

          {/* CONTACT VIEW */}
          {activeView === 'contact' && <ContactView />}

          {/* PRIVACY POLICY VIEW */}
          {activeView === 'privacy' && <PrivacyPolicyView />}

          {/* TERMS & CONDITIONS VIEW */}
          {activeView === 'terms' && <TermsConditionsView />}

          {/* OWNER / ADMIN PANEL (Strictly Owner-Only) */}
          {activeView === 'admin' && isAdmin && fbService && (
            <AdminDashboard
              phones={adminPhones}
              phoneBrands={adminBrands}
              banners={adminBanners}
              bookings={visibleAdminBookings}
              users={visibleAdminUsers}
              userBlocks={adminUserBlocks}
              deletedUserArchives={adminDeletedUsers}
              errorMessage={adminError}
              onSavePhone={fbService.upsertPhone}
              onDeletePhone={fbService.deletePhoneDoc}
              onSavePhoneBrand={fbService.upsertPhoneBrand}
              onDeletePhoneBrand={fbService.deletePhoneBrandDoc}
              onSeedPhoneBrands={fbService.seedDefaultPhoneBrandsIfEmpty}
              onSaveBanner={fbService.upsertBanner}
              onDeleteBanner={fbService.deleteBannerDoc}
              onSeedBanners={fbService.seedDefaultBannersIfEmpty}
              onUpdateBookingStatus={(id: string, status: BookingStatus) =>
                fbService.updateBookingStatusDoc(id, status)
              }
              onBlockUser={fbService.blockCustomerUser}
              onUnblockUser={fbService.unblockCustomerUser}
              onRestoreDeletedUser={(archive) =>
                fbService.restoreDeletedUserAccount(
                  archive,
                  adminPhones.length > 0 ? adminPhones : DEFAULT_PHONES
                )
              }
              onPermanentDeleteArchivedUser={fbService.permanentlyDeleteArchivedAccount}
              onSeedCatalog={fbService.seedDefaultPhonesIfEmpty}
              onExitAdmin={() => handleNavigate('home')}
              onLogout={handleLogout}
            />
          )}
        </Suspense>
      </main>

      {/* Clean Footer (No bottom navigation menus or admin links) */}
      <footer className="bg-white border-t border-slate-200 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-display font-bold text-sm text-slate-900">
            Gurudev Mobile Store
          </span>
          <span>
            In-Store Pickup Reservations · No Online Payment Required
          </span>
        </div>
      </footer>

      {/* Lazy-Loaded Modals (downloaded only when opened) */}
      <Suspense fallback={null}>
        {authModalOpen && (
          <AuthModal
            isOpen={authModalOpen}
            intent={authIntent}
            blockedRecord={blockedAuthNotice}
            deletedRecord={deletedAuthNotice}
            accountDeletedNotice={accountDeletedNotice}
            adminDeviceLimitNotice={adminDeviceLimitNotice}
            customerDeviceLimitNotice={customerDeviceLimitNotice}
            onClose={() => {
              setAuthModalOpen(false);
              blockedNoticeActiveRef.current = false;
              deletedNoticeActiveRef.current = false;
              adminDeviceLimitActiveRef.current = false;
              customerDeviceLimitActiveRef.current = false;
              setBlockedAuthNotice(null);
              setDeletedAuthNotice(null);
              setAccountDeletedNotice(false);
              setAdminDeviceLimitNotice(false);
              setCustomerDeviceLimitNotice(false);
              setPendingBookPhone(null);
            }}
            onSuccess={handleAuthSuccess}
          />
        )}

        {specsPhone && (
          <PhoneSpecsModal
            phone={specsPhone}
            onClose={() => setSpecsPhone(null)}
            onBook={handleBookClick}
          />
        )}

        {bookingPhone && (
          <BookingModal
            phone={bookingPhone}
            userProfile={userProfile}
            emailVerified={Boolean(firebaseUser?.emailVerified)}
            hasRemoteCatalog={hasRemoteCatalog}
            onClose={() => setBookingPhone(null)}
            onBackToHome={() => {
              setBookingPhone(null);
              handleNavigate('home');
            }}
            onSubmitBooking={handleCreateBooking}
            onViewMyBookings={() => setActiveView('bookings')}
            onOpenGoogleAuth={() => {
              setBookingPhone(null);
              setAuthIntent('customer');
              setAuthModalOpen(true);
            }}
          />
        )}

        {deleteAccountModalOpen && (
          <DeleteAccountModal
            isOpen={deleteAccountModalOpen}
            onClose={() => setDeleteAccountModalOpen(false)}
            onConfirm={handleConfirmDeleteAccount}
          />
        )}
      </Suspense>
    </div>
  );
}
