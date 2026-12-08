import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { deleteUser, onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Search } from 'lucide-react';
import { BannerSlider } from './components/BannerSlider';
import { Header, type ActiveView } from './components/Header';
import { PhoneCard } from './components/PhoneCard';
import { DEFAULT_BANNERS, DEFAULT_PHONE_BRANDS } from './data/defaultBanners';
import { DEFAULT_PHONES } from './data/defaultPhones';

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
import {
  ADMIN_EMAIL,
  AdminDeviceLimitExceededError,
  DeviceAlreadyLoggedInError,
  LEGACY_ADMIN_EMAIL,
  auth,
  blockCustomerUser,
  buildUserProfileFromAuth,
  claimAdminDeviceSession,
  claimCustomerDeviceBinding,
  claimRestoredAccountIfAny,
  createBookingDoc,
  deleteBannerDoc,
  deleteCurrentUserAccount,
  deletePhoneBrandDoc,
  deletePhoneDoc,
  ensureBookingCutoffMs,
  fetchDeletedAccountStatus,
  fetchUserBlockStatus,
  formatFirestoreUiError,
  isAccountDeletionInProgress,
  isGoogleSignInAttemptInProgress,
  isOwnerAdminUser,
  logoutUser,
  permanentlyDeleteArchivedAccount,
  prefetchBookingRateLimit,
  purgeLegacyBookingsBeforeCutoff,
  reconcileLegacyAcceptedBookings,
  reconcileLegacyAdminAccess,
  restoreDeletedUserAccount,
  seedDefaultBannersIfEmpty,
  seedDefaultPhoneBrandsIfEmpty,
  seedDefaultPhonesIfEmpty,
  subscribeActiveBanners,
  subscribeActivePhoneBrands,
  subscribeAllBanners,
  subscribeAllBookings,
  subscribeAllPhoneBrands,
  subscribeAllPhones,
  subscribeAllUserBlocks,
  subscribeAllUsers,
  subscribeDeletedAccountStatus,
  subscribeDeletedUserArchives,
  subscribePublishedPhones,
  subscribeUserBlockStatus,
  subscribeUserBookings,
  syncUserProfile,
  unblockCustomerUser,
  updateBookingStatusDoc,
  upsertBanner,
  upsertPhone,
  upsertPhoneBrand,
  waitForInitialConnectionProbe,
} from './services/firebase';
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
  filterCustomerUsers,
  filterPhones,
  filterVisibleBookingsForAdmin,
  isUserCurrentlyBlocked,
  pathToActiveView,
} from './utils/bookingLogic';
import {
  canSignInOnThisDevice,
  clearActiveDeviceLogin,
  clearDeviceLockAfterAccountDeletion,
  recordActiveDeviceLogin,
} from './utils/security';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>(() =>
    typeof window !== 'undefined' ? pathToActiveView(window.location.pathname) : 'home'
  );
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Catalog & Banners state
  const [remotePhones, setRemotePhones] = useState<Phone[]>([]);
  const [hasRemoteCatalog, setHasRemoteCatalog] = useState(false);
  const [adminPhones, setAdminPhones] = useState<Phone[]>([]);
  const [phonesError, setPhonesError] = useState('');

  const [remoteBanners, setRemoteBanners] = useState<Banner[]>([]);
  const [hasRemoteBanners, setHasRemoteBanners] = useState(false);
  const [adminBanners, setAdminBanners] = useState<Banner[]>([]);

  const [remoteBrands, setRemoteBrands] = useState<PhoneBrand[]>([]);
  const [hasRemoteBrands, setHasRemoteBrands] = useState(false);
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

  // 1. Auth state listener with full persistence hydration guard
  useEffect(() => {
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
      if (isAccountDeletionInProgress()) {
        return;
      }

      const fallbackProfile = buildUserProfileFromAuth(user);
      const adminStatus = isOwnerAdminUser(user);

      const deviceCheck = canSignInOnThisDevice(null, user.email);
      if (!deviceCheck.allowed) {
        customerDeviceLimitActiveRef.current = true;
        setCustomerDeviceLimitNotice(true);
        if (deviceCheck.reason === 'device-bound' && !isGoogleSignInAttemptInProgress()) {
          void signOut(auth).catch(() => {});
        }
        clearSignedOutState({ preserveCustomerDeviceLimitNotice: true });
        setAuthModalOpen(true);
        return;
      }

      if (adminStatus) {
        try {
          await claimAdminDeviceSession(user);
        } catch (err) {
          if (!active) return;
          if (err instanceof AdminDeviceLimitExceededError) {
            adminDeviceLimitActiveRef.current = true;
            setAdminDeviceLimitNotice(true);
            if (!isGoogleSignInAttemptInProgress()) {
              await signOut(auth).catch(() => {});
            }
            if (!active) return;
            clearSignedOutState({ preserveAdminDeviceLimitNotice: true });
            setActiveView((prev) => (prev === 'admin' ? 'home' : prev));
            setAuthModalOpen(true);
            return;
          }
          if (!isGoogleSignInAttemptInProgress()) {
            await signOut(auth).catch(() => {});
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
          fetchDeletedAccountStatus(user.email),
          fetchUserBlockStatus(user.uid),
        ]);
        if (!active) return;
        if (deletedRecord) {
          deletedNoticeActiveRef.current = true;
          clearDeviceLockAfterAccountDeletion();
          setDeletedAuthNotice(deletedRecord);
          setAccountDeletedNotice(false);
          if (!isGoogleSignInAttemptInProgress()) {
            await deleteUser(user).catch(async () => {
              await signOut(auth).catch(() => {});
            });
            await signOut(auth).catch(() => {});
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
          await signOut(auth).catch(() => {});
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
          await claimCustomerDeviceBinding(user);
        } catch (err) {
          if (!active) return;
          if (err instanceof DeviceAlreadyLoggedInError) {
            customerDeviceLimitActiveRef.current = true;
            setCustomerDeviceLimitNotice(true);
            if (!isGoogleSignInAttemptInProgress()) {
              await signOut(auth).catch(() => {});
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
      void prefetchBookingRateLimit(user.uid).catch(() => {});

      if (!adminStatus) {
        await claimRestoredAccountIfAny(user).catch(() => false);
      }

      try {
        const profile = await syncUserProfile(user, undefined, { skipPreChecks: true });
        if (active && auth.currentUser?.uid === user.uid) {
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
            seedDefaultPhonesIfEmpty(),
            seedDefaultBannersIfEmpty(),
            seedDefaultPhoneBrandsIfEmpty(),
          ]);
        } catch (err) {
          if (active) {
            setAdminError(formatFirestoreUiError(err));
          }
        }
      }
    };

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!user) {
        await auth.authStateReady();
        if (!active) return;
        if (auth.currentUser) {
          await applyAuthenticatedUser(auth.currentUser);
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
  }, []);

  // 2. Public published phones & active banners subscriptions
  useEffect(() => {
    let active = true;
    let unsubPhones: (() => void) | undefined;
    let unsubBanners: (() => void) | undefined;
    let unsubBrands: (() => void) | undefined;

    const timeoutPromise = new Promise<void>((resolve) => {
      setTimeout(resolve, 3000);
    });

    void Promise.race([waitForInitialConnectionProbe(), timeoutPromise]).then(() => {
      if (!active) return;

      unsubPhones = subscribePublishedPhones(
        (phones, hasDocs) => {
          setRemotePhones(phones);
          setHasRemoteCatalog(hasDocs);
          setPhonesError('');
        },
        (err) => {
          setPhonesError(formatFirestoreUiError(err));
        }
      );
      unsubBanners = subscribeActiveBanners(
        (banners, hasDocs) => {
          setRemoteBanners(banners);
          setHasRemoteBanners(hasDocs);
        },
        () => {
          // Keep DEFAULT_BANNERS fallback quietly if banners collection cannot be read
        }
      );
      unsubBrands = subscribeActivePhoneBrands(
        (brandsList, hasDocs) => {
          setRemoteBrands(brandsList);
          setHasRemoteBrands(hasDocs);
        },
        () => {
          // Keep DEFAULT_PHONE_BRANDS fallback quietly if phone_brands cannot be read
        }
      );
    });

    return () => {
      active = false;
      unsubPhones?.();
      unsubBanners?.();
      unsubBrands?.();
    };
  }, []);

  // 3. Authenticated user bookings subscription
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setUserBookings([]);
      return;
    }
    let active = true;
    let unsub: (() => void) | undefined;
    setUserBookings([]);
    setBookingsLoading(true);
    setBookingsError('');

    void ensureBookingCutoffMs().then((cutoffMs) => {
      if (!active) return;
      unsub = subscribeUserBookings(
        firebaseUser.uid,
        (list) => {
          setUserBookings(list);
          setBookingsError('');
          setBookingsLoading(false);
        },
        (err) => {
          setBookingsError(formatFirestoreUiError(err));
          setBookingsLoading(false);
        },
        cutoffMs
      );
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, [authReady, firebaseUser]);

  // 3b. Real-time block enforcement for active customer sessions
  useEffect(() => {
    if (!authReady || !firebaseUser || isAdmin) {
      return;
    }
    let active = true;
    const unsub = subscribeUserBlockStatus(
      firebaseUser.uid,
      (blockRecord) => {
        if (!active || isAccountDeletionInProgress()) return;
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
          void signOut(auth).catch(() => {});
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
  }, [authReady, firebaseUser, isAdmin]);

  // 3c. Real-time deleted-account enforcement for active customer sessions
  useEffect(() => {
    if (!authReady || !firebaseUser || isAdmin || !firebaseUser.email) {
      return;
    }
    let active = true;
    const unsub = subscribeDeletedAccountStatus(
      firebaseUser.email,
      (deletedRecord) => {
        if (!active || isAccountDeletionInProgress()) return;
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
          void signOut(auth).catch(() => {});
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
  }, [authReady, firebaseUser, isAdmin]);

  // 4. Owner-only real-time subscriptions
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) {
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
      setAdminError(formatFirestoreUiError(err));
    };
    void reconcileLegacyAdminAccess().then((uids) => {
      if (active) {
        setLegacyAdminUids(uids);
      }
    });
    const unsubPhones = subscribeAllPhones(setAdminPhones, handleAdminSubError);
    const unsubBanners = subscribeAllBanners(setAdminBanners, handleAdminSubError);
    const unsubBrands = subscribeAllPhoneBrands(setAdminBrands, handleAdminSubError);
    const unsubUsers = subscribeAllUsers(setAdminUsers, handleAdminSubError);
    const unsubUserBlocks = subscribeAllUserBlocks(
      setAdminUserBlocks,
      handleAdminSubError
    );
    const unsubDeletedUsers = subscribeDeletedUserArchives(
      setAdminDeletedUsers,
      handleAdminSubError
    );

    void ensureBookingCutoffMs().then(async (cutoffMs) => {
      if (!active) return;
      await purgeLegacyBookingsBeforeCutoff(cutoffMs);
      if (!active) return;
      void reconcileLegacyAcceptedBookings(cutoffMs);
      unsubBookings = subscribeAllBookings(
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
  }, [authReady, firebaseUser, isAdmin]);

  const visibleAdminBookings = useMemo(
    () => filterVisibleBookingsForAdmin(adminBookings, legacyAdminUids),
    [adminBookings, legacyAdminUids]
  );

  const visibleAdminUsers = useMemo(
    () => filterCustomerUsers(adminUsers, ADMIN_EMAIL, LEGACY_ADMIN_EMAIL),
    [adminUsers]
  );

  // If Firestore has published phones (or admin deleted/unpublished all), prefer remote;
  // show deterministic DEFAULT_PHONES only when Firestore has 0 documents at all.
  const storefrontPhones = useMemo(() => {
    if (hasRemoteCatalog) return remotePhones;
    return DEFAULT_PHONES;
  }, [hasRemoteCatalog, remotePhones]);

  const storefrontBanners = useMemo(() => {
    if (hasRemoteBanners) return remoteBanners;
    return DEFAULT_BANNERS;
  }, [hasRemoteBanners, remoteBanners]);

  const storefrontBrands = useMemo(() => {
    if (hasRemoteBrands) return remoteBrands;
    return DEFAULT_PHONE_BRANDS;
  }, [hasRemoteBrands, remoteBrands]);

  const brands = useMemo(() => {
    const set = new Set<string>(storefrontPhones.map((p) => p.brand));
    return ['All', ...Array.from(set)];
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
    return publishedHomePhones.filter(
      (p) => p.brand.toLowerCase() === brandFilter.toLowerCase()
    );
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
      setBrandFilter(banner.targetBrand);
      phonesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setBrandFilter('All');
      setActiveView('phones');
    }
  };

  const handleBookClick = (phone: Phone) => {
    if (phone.status !== 'Available') return;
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
    const currentUser = auth.currentUser;
    if (currentUser) {
      const adminStatus = isOwnerAdminUser(currentUser);
      setFirebaseUser(currentUser);
      setUserProfile((prev) =>
        prev && prev.uid === currentUser.uid
          ? prev
          : buildUserProfileFromAuth(currentUser)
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
    if (!firebaseUser) {
      throw new Error('You must be signed in to confirm a booking.');
    }
    const created = await createBookingDoc(firebaseUser.uid, phone, form, options);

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
      const targetUser = firebaseUser;
      void syncUserProfile(
        targetUser,
        {
          fullName: trimmedName,
          phoneNumber: trimmedPhone,
        },
        { skipPreChecks: true }
      )
        .then((updatedProfile) => {
          if (auth.currentUser?.uid === targetUser.uid) {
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
    await updateBookingStatusDoc(bookingId, 'Cancelled');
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
    await logoutUser();
    if (activeView === 'admin' || activeView === 'bookings') {
      setActiveView('home');
    }
  };

  const handleConfirmDeleteAccount = async () => {
    await deleteCurrentUserAccount();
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
        onNavigate={setActiveView}
        userProfile={userProfile}
        isAdmin={isAdmin}
        bookingsCount={userBookings.filter((b) => b.status === 'Pending' || b.status === 'Confirm Booking').length}
        onOpenAuth={() => {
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
        onOpenDeleteAccount={() => setDeleteAccountModalOpen(true)}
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
                {storefrontBrands.map((tile) => {
                  const isSelected =
                    brandFilter.toLowerCase() === tile.name.toLowerCase();
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setBrandFilter((prev) =>
                          prev.toLowerCase() === tile.name.toLowerCase()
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
                      className={`group rounded-xl border px-2 py-3 flex flex-col items-center justify-center gap-1 text-center transition-all hover:-translate-y-0.5 ${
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
                        className={`text-[11px] font-semibold truncate max-w-full ${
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

              {homeFilteredPhones.length === 0 ? (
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
                      priority={idx < 2}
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
                {brands.map((brand) => (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => setBrandFilter(brand)}
                    className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      brandFilter === brand
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {brand}
                  </button>
                ))}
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
                    priority={idx < 2}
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
          {activeView === 'admin' && isAdmin && (
            <AdminDashboard
              phones={adminPhones}
              phoneBrands={adminBrands}
              banners={adminBanners}
              bookings={visibleAdminBookings}
              users={visibleAdminUsers}
              userBlocks={adminUserBlocks}
              deletedUserArchives={adminDeletedUsers}
              errorMessage={adminError}
              onSavePhone={upsertPhone}
              onDeletePhone={deletePhoneDoc}
              onSavePhoneBrand={upsertPhoneBrand}
              onDeletePhoneBrand={deletePhoneBrandDoc}
              onSeedPhoneBrands={seedDefaultPhoneBrandsIfEmpty}
              onSaveBanner={upsertBanner}
              onDeleteBanner={deleteBannerDoc}
              onSeedBanners={seedDefaultBannersIfEmpty}
              onUpdateBookingStatus={(id: string, status: BookingStatus) =>
                updateBookingStatusDoc(id, status)
              }
              onBlockUser={blockCustomerUser}
              onUnblockUser={unblockCustomerUser}
              onRestoreDeletedUser={(archive) =>
                restoreDeletedUserAccount(
                  archive,
                  adminPhones.length > 0 ? adminPhones : DEFAULT_PHONES
                )
              }
              onPermanentDeleteArchivedUser={permanentlyDeleteArchivedAccount}
              onSeedCatalog={seedDefaultPhonesIfEmpty}
              onExitAdmin={() => setActiveView('home')}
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
              setActiveView('home');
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
