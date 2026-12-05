import { getApps, initializeApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  getFirestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_BANNERS, DEFAULT_PHONE_BRANDS } from '../data/defaultBanners';
import { DEFAULT_PHONES } from '../data/defaultPhones';
import type {
  ArchivedBookingSnapshot,
  Banner,
  Booking,
  BookingFormInput,
  BookingStatus,
  DeletedAccountRecord,
  DeletedUserArchive,
  Phone,
  PhoneBrand,
  RestoredAccountClaim,
  UserBlockFormInput,
  UserBlockRecord,
  UserProfile,
} from '../types/store';
import {
  BLUEPRINT_LIMITS,
  MAX_ARCHIVED_BOOKINGS_PER_USER,
  buildFallbackUserProfile,
  computeTemporaryBlockExpiryMs,
  filterBookingsByCutoff,
  filterCustomerUsers,
  formatBlockedUserMessage,
  getTodayIsoDate,
  isBookingBeforeCutoff,
  isOwnerEmail,
  isUserCurrentlyBlocked,
  normalizeBookingStatus,
  resolveBookingColor,
  resolveRestoredBookingImageUrl,
  sanitizeArchivedBookingSnapshot,
  sanitizeText,
  slugifyPhoneId,
  validateBookingInput,
  validateUserBlockInput,
} from '../utils/bookingLogic';
import {
  ADMIN_ALREADY_LOGIN_MESSAGE,
  ADMIN_MAX_ACTIVE_DEVICES,
  buildBookingSubmissionFingerprint,
  canSignInOnThisDevice,
  checkBookingRateLimit,
  checkDuplicateBookingFingerprint,
  clearActiveDeviceLogin,
  clearBookingRateLimit,
  clearDeviceLockAfterAccountDeletion,
  computeServerBookingRateLimitPlan,
  CUSTOMER_ALREADY_LOGIN_MESSAGE,
  evaluateAdminDeviceLogin,
  evaluateAdminDeviceLogout,
  evaluateCustomerDeviceBinding,
  formatDeletedAccountMessage,
  generateBookingAttemptId,
  getOrCreateAdminDeviceId,
  getOrCreateCustomerDeviceId,
  getStoredAdminDeviceId,
  getStoredCustomerDeviceId,
  isValidSafeImageUrl,
  normalizeAdminActiveDeviceIds,
  normalizeEmailToDeletedAccountId,
  PRIMARY_STORE_ADMIN_EMAIL,
  recordActiveDeviceLogin,
  recordBookingAttempt,
  recordBookingFingerprint,
  redactErrorForConsoleLog,
  resolveAppCheckSiteKey,
  sanitizeUiErrorMessage,
  SECONDARY_ADMIN_PERSONAL_EMAIL,
} from '../utils/security';

const IS_PROD_ENV =
  typeof import.meta !== 'undefined' &&
  Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);

export const ADMIN_EMAIL = PRIMARY_STORE_ADMIN_EMAIL;
export const LEGACY_ADMIN_EMAIL = SECONDARY_ADMIN_PERSONAL_EMAIL;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const APP_CHECK_SITE_KEY = resolveAppCheckSiteKey(
  typeof import.meta !== 'undefined'
    ? (import.meta as { env?: Record<string, string | undefined> }).env
        ?.VITE_FIREBASE_APP_CHECK_SITE_KEY
    : undefined,
  (firebaseConfig as { recaptchaSiteKey?: string }).recaptchaSiteKey
);

export const appCheck: AppCheck | null = (() => {
  if (typeof window === 'undefined' || !APP_CHECK_SITE_KEY) {
    return null;
  }
  try {
    return initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    if (!IS_PROD_ENV) {
      console.warn('App Check initialization skipped:', err);
    }
    return null;
  }
})();

export function isAppCheckConfigured(): boolean {
  return Boolean(appCheck);
}

export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', redactErrorForConsoleLog(errInfo, IS_PROD_ENV));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreUiError(error: unknown): string {
  return sanitizeUiErrorMessage(error, IS_PROD_ENV);
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (!IS_PROD_ENV && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        console.error('Please check your Firebase configuration.');
      }
    }
  }
}

const initialConnectionProbePromise = testConnection();

export function waitForInitialConnectionProbe(): Promise<void> {
  return initialConnectionProbePromise;
}

function toMillis(val: unknown): number | undefined {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  return undefined;
}

export function isOwnerAdminUser(user: User | null): boolean {
  return Boolean(user && isOwnerEmail(user.email, user.emailVerified, ADMIN_EMAIL));
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  return isOwnerAdminUser(user);
}

export function buildUserProfileFromAuth(user: User): UserProfile {
  return buildFallbackUserProfile(user, ADMIN_EMAIL);
}

export class DeviceAlreadyLoggedInError extends Error {
  readonly code = 'auth/already-logged-in';
  readonly activeEmail?: string;

  constructor(message: string, activeEmail?: string) {
    super(message);
    this.name = 'DeviceAlreadyLoggedInError';
    this.activeEmail = activeEmail;
  }
}

export class UserAccountBlockedError extends Error {
  readonly code = 'auth/account-blocked';
  readonly blockRecord: UserBlockRecord;

  constructor(blockRecord: UserBlockRecord, context: 'login' | 'booking' = 'login') {
    super(formatBlockedUserMessage(blockRecord, context));
    this.name = 'UserAccountBlockedError';
    this.blockRecord = blockRecord;
  }
}

export class DeletedAccountError extends Error {
  readonly code = 'auth/account-deleted';
  readonly deletedRecord: DeletedAccountRecord;

  constructor(email: string | null | undefined, deletedRecord: DeletedAccountRecord) {
    super(formatDeletedAccountMessage(email || deletedRecord.email));
    this.name = 'DeletedAccountError';
    this.deletedRecord = deletedRecord;
  }
}

export class AdminDeviceLimitExceededError extends Error {
  readonly code = 'auth/admin-device-limit-exceeded';

  constructor() {
    super(ADMIN_ALREADY_LOGIN_MESSAGE);
    this.name = 'AdminDeviceLimitExceededError';
  }
}

const ADMIN_DEVICE_SESSIONS_COLLECTION = 'admin_device_sessions';
const ADMIN_DEVICE_SESSIONS_DOC_ID = 'owner';
const inFlightAdminSessionClaims = new Map<string, Promise<void>>();

export async function claimAdminDeviceSession(user: User | null): Promise<void> {
  if (!user || !isOwnerAdminUser(user)) {
    return;
  }

  const deviceId = getOrCreateAdminDeviceId();
  const claimKey = `${user.uid}:${deviceId}`;
  const existingClaim = inFlightAdminSessionClaims.get(claimKey);
  if (existingClaim) {
    return existingClaim;
  }

  const promise = (async () => {
    const sessionRef = doc(db, ADMIN_DEVICE_SESSIONS_COLLECTION, ADMIN_DEVICE_SESSIONS_DOC_ID);

    // Fast path for already-active devices (e.g. reload on Devices 1-4): avoids extra write
    try {
      let preSnap: Awaited<ReturnType<typeof getDoc>>;
      try {
        preSnap = await getDocFromServer(sessionRef);
      } catch {
        preSnap = await getDoc(sessionRef);
      }
      if (preSnap.exists()) {
        const preData = preSnap.data() as Record<string, unknown>;
        const currentIds = normalizeAdminActiveDeviceIds(
          preData.activeDeviceIds,
          ADMIN_MAX_ACTIVE_DEVICES
        );
        if (currentIds.includes(deviceId)) {
          return;
        }
        if (currentIds.length >= ADMIN_MAX_ACTIVE_DEVICES) {
          throw new AdminDeviceLimitExceededError();
        }
      }
    } catch (preErr) {
      if (preErr instanceof AdminDeviceLimitExceededError) {
        throw preErr;
      }
      // Fall through to atomic transaction below
    }

    // Atomic server-side transaction prevents concurrent logins from exceeding 4 active devices
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(sessionRef);
        if (!snap.exists()) {
          tx.set(sessionRef, {
            id: ADMIN_DEVICE_SESSIONS_DOC_ID,
            adminEmail: ADMIN_EMAIL,
            maxDevices: ADMIN_MAX_ACTIVE_DEVICES,
            activeDeviceIds: [deviceId],
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const decision = evaluateAdminDeviceLogin(
          snap.data()?.activeDeviceIds,
          deviceId,
          ADMIN_MAX_ACTIVE_DEVICES
        );
        if (!decision.allowed) {
          throw new AdminDeviceLimitExceededError();
        }
        if (decision.alreadyActive) {
          return;
        }

        tx.update(sessionRef, {
          activeDeviceIds: decision.nextActiveDeviceIds,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      if (error instanceof AdminDeviceLimitExceededError) {
        throw error;
      }
      const errCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const errMsg = error instanceof Error ? error.message : String(error);
      if (
        errCode === 'permission-denied' ||
        errMsg.includes('Missing or insufficient permissions')
      ) {
        try {
          const latestSnap = await getDocFromServer(sessionRef);
          if (latestSnap.exists()) {
            const latestIds = normalizeAdminActiveDeviceIds(
              latestSnap.data()?.activeDeviceIds,
              ADMIN_MAX_ACTIVE_DEVICES
            );
            if (!latestIds.includes(deviceId) && latestIds.length >= ADMIN_MAX_ACTIVE_DEVICES) {
              throw new AdminDeviceLimitExceededError();
            }
          }
        } catch (checkErr) {
          if (checkErr instanceof AdminDeviceLimitExceededError) {
            throw checkErr;
          }
        }
      }
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `${ADMIN_DEVICE_SESSIONS_COLLECTION}/${ADMIN_DEVICE_SESSIONS_DOC_ID}`
      );
    }
  })().finally(() => {
    inFlightAdminSessionClaims.delete(claimKey);
  });

  inFlightAdminSessionClaims.set(claimKey, promise);
  return promise;
}

export async function releaseAdminDeviceSession(user: User | null): Promise<void> {
  if (!user || !isOwnerAdminUser(user)) {
    return;
  }

  const deviceId = getStoredAdminDeviceId();
  if (!deviceId) {
    return;
  }

  const sessionRef = doc(db, ADMIN_DEVICE_SESSIONS_COLLECTION, ADMIN_DEVICE_SESSIONS_DOC_ID);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(sessionRef);
      if (!snap.exists()) {
        return;
      }
      const result = evaluateAdminDeviceLogout(
        snap.data()?.activeDeviceIds,
        deviceId,
        ADMIN_MAX_ACTIVE_DEVICES
      );
      if (!result.changed) {
        return;
      }
      tx.update(sessionRef, {
        activeDeviceIds: result.nextActiveDeviceIds,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!IS_PROD_ENV) {
      console.warn('Admin device session release warning:', error);
    }
  }
}

const CUSTOMER_DEVICE_BINDINGS_COLLECTION = 'customer_device_bindings';
const inFlightCustomerDeviceClaims = new Map<string, Promise<void>>();

export async function claimCustomerDeviceBinding(user: User | null): Promise<void> {
  if (!user || !user.emailVerified || !user.email || isOwnerAdminUser(user)) {
    return;
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const deviceId = getOrCreateCustomerDeviceId();
  const claimKey = `${user.uid}:${deviceId}`;
  const existingClaim = inFlightCustomerDeviceClaims.get(claimKey);
  if (existingClaim) {
    return existingClaim;
  }

  const promise = (async () => {
    const bindingRef = doc(db, CUSTOMER_DEVICE_BINDINGS_COLLECTION, deviceId);

    // Fast path for repeat login with the already-bound Gmail on this device (0 writes)
    try {
      let preSnap: Awaited<ReturnType<typeof getDoc>>;
      try {
        preSnap = await getDocFromServer(bindingRef);
      } catch (serverErr) {
        const code =
          typeof serverErr === 'object' && serverErr !== null && 'code' in serverErr
            ? String((serverErr as { code?: unknown }).code || '')
            : '';
        const msg = serverErr instanceof Error ? serverErr.message : String(serverErr);
        if (
          code === 'permission-denied' ||
          msg.includes('Missing or insufficient permissions')
        ) {
          throw serverErr;
        }
        preSnap = await getDoc(bindingRef);
      }
      if (preSnap.exists()) {
        const preData = preSnap.data() as Record<string, unknown>;
        const decision = evaluateCustomerDeviceBinding(
          typeof preData.boundEmail === 'string' ? preData.boundEmail : '',
          normalizedEmail
        );
        if (!decision.allowed) {
          throw new DeviceAlreadyLoggedInError(
            CUSTOMER_ALREADY_LOGIN_MESSAGE,
            'boundEmail' in decision ? decision.boundEmail : undefined
          );
        }
        if (decision.mode === 'reuse' && String(preData.boundUid || '') === user.uid) {
          return;
        }
      }
    } catch (preErr) {
      if (preErr instanceof DeviceAlreadyLoggedInError) {
        throw preErr;
      }
      const code =
        typeof preErr === 'object' && preErr !== null && 'code' in preErr
          ? String((preErr as { code?: unknown }).code || '')
          : '';
      const msg = preErr instanceof Error ? preErr.message : String(preErr);
      if (
        code === 'permission-denied' ||
        msg.includes('Missing or insufficient permissions')
      ) {
        // Security rules deny reading a device binding that belongs to a different customer Gmail
        throw new DeviceAlreadyLoggedInError(CUSTOMER_ALREADY_LOGIN_MESSAGE);
      }
      // Fall through to atomic transaction
    }

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(bindingRef);
        if (!snap.exists()) {
          tx.set(bindingRef, {
            deviceId,
            boundEmail: normalizedEmail,
            boundUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const data = snap.data() as Record<string, unknown>;
        const decision = evaluateCustomerDeviceBinding(
          typeof data.boundEmail === 'string' ? data.boundEmail : '',
          normalizedEmail
        );
        if (!decision.allowed) {
          throw new DeviceAlreadyLoggedInError(
            CUSTOMER_ALREADY_LOGIN_MESSAGE,
            'boundEmail' in decision ? decision.boundEmail : undefined
          );
        }
        if (decision.mode === 'reuse' && String(data.boundUid || '') !== user.uid) {
          tx.update(bindingRef, {
            boundUid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (error) {
      if (error instanceof DeviceAlreadyLoggedInError) {
        throw error;
      }
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const msg = error instanceof Error ? error.message : String(error);
      if (
        code === 'permission-denied' ||
        msg.includes('Missing or insufficient permissions')
      ) {
        throw new DeviceAlreadyLoggedInError(CUSTOMER_ALREADY_LOGIN_MESSAGE);
      }
      // Do not block customer login on transient offline/network blips when local binding passed
      if (!IS_PROD_ENV) {
        console.warn('Customer device binding sync deferred:', error);
      }
    }
  })().finally(() => {
    inFlightCustomerDeviceClaims.delete(claimKey);
  });

  inFlightCustomerDeviceClaims.set(claimKey, promise);
  return promise;
}

export async function releaseCustomerDeviceBindingForAccountDeletion(
  user: User | null
): Promise<void> {
  if (!user || isOwnerAdminUser(user)) {
    return;
  }
  const deviceId = getStoredCustomerDeviceId();
  if (!deviceId) {
    return;
  }
  try {
    await deleteDoc(doc(db, CUSTOMER_DEVICE_BINDINGS_COLLECTION, deviceId));
  } catch {
    // Ignore if binding does not exist or cannot be removed
  }
}

function mapDeletedAccountDoc(
  raw: Record<string, unknown>,
  docId = ''
): DeletedAccountRecord {
  return {
    id: String(raw.id || docId),
    email: String(raw.email || '').trim().toLowerCase(),
    deletedUid: String(raw.deletedUid || ''),
    deletedAtMs: toMillis(raw.deletedAt),
    permanentlyPurged: Boolean(raw.permanentlyPurged),
  };
}

function mapDeletedUserArchiveDoc(
  raw: Record<string, unknown>,
  docId = ''
): DeletedUserArchive {
  const rawArchived = Array.isArray(raw.archivedBookings) ? raw.archivedBookings : [];
  const archivedBookings: ArchivedBookingSnapshot[] = rawArchived
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null
    )
    .slice(0, MAX_ARCHIVED_BOOKINGS_PER_USER)
    .map((item, idx) =>
      sanitizeArchivedBookingSnapshot(
        item,
        String(item.id || `arch_${idx}`),
        Number(item.createdAtMs || 0),
        Number(item.updatedAtMs || 0)
      )
    );

  return {
    id: String(raw.id || docId),
    email: String(raw.email || '').trim().toLowerCase(),
    deletedUid: String(raw.deletedUid || ''),
    fullName: String(raw.fullName || 'Customer'),
    phoneNumber: String(raw.phoneNumber || ''),
    originalCreatedAtMs: Number(raw.originalCreatedAtMs || 0),
    deletedAtMs: toMillis(raw.deletedAt),
    bookingCount: archivedBookings.length,
    archivedBookings,
  };
}

export async function fetchDeletedAccountStatus(
  email: string | null | undefined
): Promise<DeletedAccountRecord | null> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  if (cleanEmail === ADMIN_EMAIL) return null;
  const docId = normalizeEmailToDeletedAccountId(cleanEmail);
  if (!docId) return null;

  const ref = doc(db, 'deleted_accounts', docId);
  try {
    let snap: Awaited<ReturnType<typeof getDoc>>;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return null;
    return mapDeletedAccountDoc(snap.data() as Record<string, unknown>, snap.id);
  } catch {
    return null;
  }
}

export function subscribeDeletedAccountStatus(
  email: string,
  onData: (deleted: DeletedAccountRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanEmail = email.trim().toLowerCase();
  const docId = normalizeEmailToDeletedAccountId(cleanEmail);
  if (!cleanEmail || !docId || cleanEmail === ADMIN_EMAIL) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'deleted_accounts', docId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapDeletedAccountDoc(snap.data() as Record<string, unknown>, snap.id));
    },
    (err) => {
      if (onError) {
        onError(err);
      }
    }
  );
}

export function subscribeDeletedUserArchives(
  onData: (archives: DeletedUserArchive[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isOwnerAdminUser(auth.currentUser)) {
    onData([]);
    return () => {};
  }
  const path = 'deleted_user_archives';
  return onSnapshot(
    query(collection(db, path), limit(200)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapDeletedUserArchiveDoc(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => (b.deletedAtMs || 0) - (a.deletedAtMs || 0));
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function restoreDeletedUserAccount(
  archive: DeletedUserArchive,
  catalogPhones: Phone[] = DEFAULT_PHONES
): Promise<void> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    throw new Error('Only the verified store owner can restore deleted customer accounts.');
  }

  const archiveId = archive.id.trim();
  const safeEmail = sanitizeText(archive.email.trim().toLowerCase(), BLUEPRINT_LIMITS.email.maxLength);
  const previousUid = sanitizeText(archive.deletedUid.trim(), BLUEPRINT_LIMITS.id.maxLength);

  if (!archiveId || !safeEmail || !previousUid || !BLUEPRINT_LIMITS.id.pattern.test(previousUid)) {
    throw new Error('Invalid deleted user archive record.');
  }
  if (safeEmail === ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Owner admin account cannot be restored via customer recovery.');
  }

  const safeName =
    sanitizeText(archive.fullName, BLUEPRINT_LIMITS.fullName.maxLength) ||
    sanitizeText(safeEmail.split('@')[0] || 'Customer', BLUEPRINT_LIMITS.fullName.maxLength) ||
    'Customer';
  const safePhone = sanitizeText(archive.phoneNumber || '', BLUEPRINT_LIMITS.phoneNumber.maxLength);

  const batch = writeBatch(db);
  const userRef = doc(db, 'users', previousUid);
  const tombstoneRef = doc(db, 'deleted_accounts', archiveId);
  const archiveRef = doc(db, 'deleted_user_archives', archiveId);
  const claimRef = doc(db, 'restored_account_claims', archiveId);

  batch.delete(tombstoneRef);
  batch.delete(archiveRef);

  batch.set(userRef, {
    uid: previousUid,
    fullName: safeName,
    email: safeEmail,
    phoneNumber: safePhone,
    role: 'customer',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const restoredBookingIds: string[] = [];
  const bookingsToRestore = archive.archivedBookings.slice(0, MAX_ARCHIVED_BOOKINGS_PER_USER);

  for (let idx = 0; idx < bookingsToRestore.length; idx++) {
    const snap = bookingsToRestore[idx];
    const safeBookingId =
      snap.id && BLUEPRINT_LIMITS.id.pattern.test(snap.id)
        ? snap.id.slice(0, BLUEPRINT_LIMITS.id.maxLength)
        : `rst_${Date.now().toString(36)}_${idx}`;
    const safePhoneName =
      sanitizeText(snap.phoneName || 'Smartphone', BLUEPRINT_LIMITS.phoneName.maxLength) ||
      'Smartphone';
    const safePhoneId =
      snap.phoneId && BLUEPRINT_LIMITS.id.pattern.test(snap.phoneId)
        ? snap.phoneId.slice(0, BLUEPRINT_LIMITS.id.maxLength)
        : slugifyPhoneId(safePhoneName);
    const resolvedImage = resolveRestoredBookingImageUrl(
      snap.phoneImageUrl,
      safePhoneId,
      safePhoneName,
      catalogPhones
    );
    const safePrice = Math.min(
      BLUEPRINT_LIMITS.price.max,
      Math.max(
        BLUEPRINT_LIMITS.price.min,
        Math.round(Number.isFinite(snap.phonePrice) ? snap.phonePrice : BLUEPRINT_LIMITS.price.min)
      )
    );
    const safeCustomerName =
      sanitizeText(snap.customerName || safeName, BLUEPRINT_LIMITS.customerName.maxLength) ||
      safeName;
    const rawMobile = sanitizeText(snap.mobileNumber || '', BLUEPRINT_LIMITS.mobileNumber.maxLength);
    const safeMobile = BLUEPRINT_LIMITS.mobileNumber.pattern.test(rawMobile)
      ? rawMobile
      : '0000000000';
    const rawDate = sanitizeText(snap.bookingDate || '', BLUEPRINT_LIMITS.bookingDate.maxLength);
    const safeDate = BLUEPRINT_LIMITS.bookingDate.pattern.test(rawDate)
      ? rawDate
      : getTodayIsoDate();
    const rawTime = sanitizeText(snap.bookingTime || '10:00 AM', BLUEPRINT_LIMITS.bookingTime.maxLength);
    const safeTime =
      rawTime.length >= BLUEPRINT_LIMITS.bookingTime.minLength ? rawTime : '10:00 AM';
    const phoneBrand = sanitizeText(snap.phoneBrand || '', BLUEPRINT_LIMITS.brand.maxLength);
    const phoneRamStorage = sanitizeText(
      snap.phoneRamStorage || '',
      BLUEPRINT_LIMITS.specs.ramStorage
    );
    const phoneColor = sanitizeText(snap.phoneColor || '', BLUEPRINT_LIMITS.specs.color);

    restoredBookingIds.push(safeBookingId);
    batch.set(doc(db, 'bookings', safeBookingId), {
      id: safeBookingId,
      userId: previousUid,
      phoneId: safePhoneId,
      phoneName:
        safePhoneName.length >= BLUEPRINT_LIMITS.phoneName.minLength
          ? safePhoneName
          : 'Smartphone',
      phonePrice: safePrice,
      phoneImageUrl: resolvedImage,
      ...(phoneBrand ? { phoneBrand } : {}),
      ...(phoneRamStorage ? { phoneRamStorage } : {}),
      ...(phoneColor ? { phoneColor } : {}),
      customerName:
        safeCustomerName.length >= BLUEPRINT_LIMITS.customerName.minLength
          ? safeCustomerName
          : 'Customer',
      mobileNumber: safeMobile,
      bookingDate: safeDate,
      bookingTime: safeTime,
      status: normalizeBookingStatus(snap.status),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(claimRef, {
    id: archiveId,
    email: safeEmail,
    previousUid,
    fullName: safeName,
    phoneNumber: safePhone,
    restoredBookingIds,
    restoredByEmail: ADMIN_EMAIL,
    restoredAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `deleted_user_archives/${archiveId}`);
  }
}

export async function permanentlyDeleteArchivedAccount(
  archive: DeletedUserArchive
): Promise<void> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    throw new Error('Only the verified store owner can permanently delete archived accounts.');
  }

  const archiveId = archive.id.trim();
  const safeEmail = sanitizeText(archive.email.trim().toLowerCase(), BLUEPRINT_LIMITS.email.maxLength);
  const previousUid = sanitizeText(archive.deletedUid.trim(), BLUEPRINT_LIMITS.id.maxLength);
  if (!archiveId || !safeEmail || !previousUid) {
    throw new Error('Invalid deleted user archive record.');
  }
  if (safeEmail === ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Owner admin account cannot be purged.');
  }

  const tombstoneRef = doc(db, 'deleted_accounts', archiveId);
  const archiveRef = doc(db, 'deleted_user_archives', archiveId);
  const claimRef = doc(db, 'restored_account_claims', archiveId);

  try {
    const [tombstoneSnap, claimSnap] = await Promise.all([
      getDoc(tombstoneRef),
      getDoc(claimRef),
    ]);
    const batch = writeBatch(db);
    if (tombstoneSnap.exists()) {
      batch.update(tombstoneRef, { permanentlyPurged: true });
    } else {
      batch.set(tombstoneRef, {
        id: archiveId,
        email: safeEmail,
        deletedUid: previousUid,
        deletedAt: serverTimestamp(),
        permanentlyPurged: true,
      });
    }
    batch.delete(archiveRef);
    if (claimSnap.exists()) {
      batch.delete(claimRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `deleted_user_archives/${archiveId}`);
  }
}

const inFlightClaimRestores = new Map<string, Promise<boolean>>();

export async function claimRestoredAccountIfAny(user: User): Promise<boolean> {
  if (!user.emailVerified || !user.email || isOwnerAdminUser(user)) {
    return false;
  }
  const existingPromise = inFlightClaimRestores.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    const safeEmail = user.email!.trim().toLowerCase();
    const claimId = normalizeEmailToDeletedAccountId(safeEmail);
    if (!claimId) return false;

    const claimRef = doc(db, 'restored_account_claims', claimId);
    let claimSnap: Awaited<ReturnType<typeof getDoc>>;
    try {
      try {
        claimSnap = await getDocFromServer(claimRef);
      } catch {
        claimSnap = await getDoc(claimRef);
      }
    } catch {
      return false;
    }

    if (!claimSnap.exists()) return false;
    const rawClaim = claimSnap.data() as Record<string, unknown>;
    const claim: RestoredAccountClaim = {
      id: String(rawClaim.id || claimSnap.id),
      email: String(rawClaim.email || '').trim().toLowerCase(),
      previousUid: String(rawClaim.previousUid || '').trim(),
      fullName: String(rawClaim.fullName || 'Customer'),
      phoneNumber: String(rawClaim.phoneNumber || ''),
      restoredBookingIds: Array.isArray(rawClaim.restoredBookingIds)
        ? rawClaim.restoredBookingIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
        : [],
      restoredByEmail: String(rawClaim.restoredByEmail || ''),
      restoredAtMs: toMillis(rawClaim.restoredAt),
    };

    const newUserRef = doc(db, 'users', user.uid);
    const oldUserRef =
      claim.previousUid && claim.previousUid !== user.uid
        ? doc(db, 'users', claim.previousUid)
        : null;

    const [newUserSnap, oldUserSnap] = await Promise.all([
      getDoc(newUserRef),
      oldUserRef ? getDoc(oldUserRef).catch(() => null) : Promise.resolve(null),
    ]);

    const oldData = oldUserSnap?.exists() ? (oldUserSnap.data() as Record<string, unknown>) : null;
    const restoredName =
      sanitizeText(
        String(oldData?.fullName || claim.fullName || user.displayName || 'Customer'),
        BLUEPRINT_LIMITS.fullName.maxLength
      ) || 'Customer';
    const restoredPhone = sanitizeText(
      String(oldData?.phoneNumber || claim.phoneNumber || ''),
      BLUEPRINT_LIMITS.phoneNumber.maxLength
    );

    const bookingsToMigrate: string[] = [];
    if (claim.previousUid && claim.previousUid !== user.uid) {
      for (const bookingId of claim.restoredBookingIds.slice(0, MAX_ARCHIVED_BOOKINGS_PER_USER)) {
        try {
          const bSnap = await getDoc(doc(db, 'bookings', bookingId));
          if (bSnap.exists() && String(bSnap.data()?.userId || '') === claim.previousUid) {
            bookingsToMigrate.push(bookingId);
          }
        } catch {
          // Skip unreadable or removed bookings safely
        }
      }
    }

    const batch = writeBatch(db);
    if (!newUserSnap.exists()) {
      batch.set(newUserRef, {
        uid: user.uid,
        fullName: restoredName,
        email: safeEmail,
        phoneNumber: restoredPhone,
        role: 'customer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(newUserRef, {
        fullName: restoredName,
        phoneNumber: restoredPhone,
        role: 'customer',
        updatedAt: serverTimestamp(),
      });
    }

    for (const bookingId of bookingsToMigrate) {
      batch.update(doc(db, 'bookings', bookingId), {
        userId: user.uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (oldUserRef && oldUserSnap?.exists()) {
      batch.delete(oldUserRef);
    }
    batch.delete(claimRef);

    try {
      await batch.commit();
      return true;
    } catch (err) {
      if (!IS_PROD_ENV) {
        console.warn('Restored account claim migration skipped:', err);
      }
      return false;
    }
  })().finally(() => {
    inFlightClaimRestores.delete(user.uid);
  });

  inFlightClaimRestores.set(user.uid, promise);
  return promise;
}

function mapUserBlockDoc(raw: Record<string, unknown>, docId = ''): UserBlockRecord {
  return {
    uid: String(raw.uid || docId),
    email: String(raw.email || ''),
    fullName: String(raw.fullName || ''),
    blocked: Boolean(raw.blocked),
    blockType: raw.blockType === 'temporary' ? 'temporary' : 'permanent',
    reason: String(raw.reason || ''),
    blockedByEmail: String(raw.blockedByEmail || ''),
    blockedAtMs: toMillis(raw.blockedAt),
    blockExpiresAtMs: toMillis(raw.blockExpiresAt),
    updatedAtMs: toMillis(raw.updatedAt),
  };
}

export async function fetchUserBlockStatus(uid: string): Promise<UserBlockRecord | null> {
  if (!uid) return null;
  if (auth.currentUser?.uid === uid && isOwnerAdminUser(auth.currentUser)) {
    return null;
  }
  const ref = doc(db, 'user_blocks', uid);
  try {
    let snap: Awaited<ReturnType<typeof getDoc>>;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return null;
    return mapUserBlockDoc(snap.data() as Record<string, unknown>, snap.id);
  } catch {
    return null;
  }
}

export function subscribeUserBlockStatus(
  uid: string,
  onData: (block: UserBlockRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `user_blocks/${uid}`;
  return onSnapshot(
    doc(db, 'user_blocks', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapUserBlockDoc(snap.data(), snap.id));
    },
    (error) => reportSnapshotError(error, OperationType.GET, path, onError)
  );
}

export function subscribeAllUserBlocks(
  onData: (blocks: UserBlockRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'user_blocks';
  return onSnapshot(
    query(collection(db, path), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapUserBlockDoc(d.data(), d.id))
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function blockCustomerUser(
  targetUser: UserProfile,
  input: UserBlockFormInput
): Promise<void> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    throw new Error('Only the verified store owner can block customer accounts.');
  }
  const currentAdmin = auth.currentUser!;
  if (
    targetUser.uid === currentAdmin.uid ||
    targetUser.role === 'admin' ||
    targetUser.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()
  ) {
    throw new Error('The store owner account cannot be blocked.');
  }

  const validation = validateUserBlockInput(input);
  if (!validation.valid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid block details.';
    throw new Error(firstErr);
  }

  const path = `user_blocks/${targetUser.uid}`;
  const ref = doc(db, 'user_blocks', targetUser.uid);
  const safeName = sanitizeText(
    targetUser.fullName || targetUser.email.split('@')[0] || 'Customer',
    BLUEPRINT_LIMITS.fullName.maxLength
  );
  const safeEmail = sanitizeText(targetUser.email, BLUEPRINT_LIMITS.email.maxLength);
  const expiresAtTs =
    input.blockType === 'temporary' && validation.parsedHours
      ? Timestamp.fromMillis(computeTemporaryBlockExpiryMs(validation.parsedHours))
      : undefined;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid: targetUser.uid,
        email: safeEmail,
        fullName: safeName,
        blocked: true,
        blockType: input.blockType,
        reason: validation.sanitizedReason,
        blockedByEmail: ADMIN_EMAIL,
        blockedAt: serverTimestamp(),
        ...(expiresAtTs ? { blockExpiresAt: expiresAtTs } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        fullName: safeName,
        blocked: true,
        blockType: input.blockType,
        reason: validation.sanitizedReason,
        blockedByEmail: ADMIN_EMAIL,
        blockedAt: serverTimestamp(),
        blockExpiresAt: expiresAtTs ?? deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unblockCustomerUser(targetUser: UserProfile): Promise<void> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    throw new Error('Only the verified store owner can unblock customer accounts.');
  }
  const path = `user_blocks/${targetUser.uid}`;
  const ref = doc(db, 'user_blocks', targetUser.uid);
  const safeName = sanitizeText(
    targetUser.fullName || targetUser.email.split('@')[0] || 'Customer',
    BLUEPRINT_LIMITS.fullName.maxLength
  );

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) return;
    await updateDoc(ref, {
      fullName: safeName,
      blocked: false,
      blockExpiresAt: deleteField(),
      blockedByEmail: ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

let googleSignInAttemptInProgress = false;

export function isGoogleSignInAttemptInProgress(): boolean {
  return googleSignInAttemptInProgress;
}

export async function signInWithGoogle(options?: {
  allowOwnerBypass?: boolean;
}): Promise<User> {
  const previousAuthUser = auth.currentUser;
  if (!options?.allowOwnerBypass) {
    const preCheck = canSignInOnThisDevice(previousAuthUser);
    if (!preCheck.allowed) {
      throw new DeviceAlreadyLoggedInError(
        preCheck.message || CUSTOMER_ALREADY_LOGIN_MESSAGE,
        preCheck.activeLock?.email || preCheck.boundLock?.email
      );
    }
  }

  googleProvider.setCustomParameters({ prompt: 'select_account' });
  googleSignInAttemptInProgress = true;

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const ownerAdmin = isOwnerAdminUser(cred.user);

    // Admin Login Rule (separate from customer): gurudevmobilestore@gmail.com allows max 4 independent active devices
    if (ownerAdmin) {
      try {
        await claimAdminDeviceSession(cred.user);
      } catch (err) {
        // Reject ONLY this 5th device locally; existing 4 active devices stay untouched
        await signOut(auth).catch(() => {});
        throw err;
      }
      recordActiveDeviceLogin(cred.user);
      return cred.user;
    }

    // Customer Login Rules (separate from admin): 1 device = 1 customer Gmail
    const deletedRecord = await fetchDeletedAccountStatus(cred.user.email);
    if (deletedRecord) {
      clearActiveDeviceLogin();
      await deleteUser(cred.user).catch(async () => {
        await signOut(auth).catch(() => {});
      });
      await signOut(auth).catch(() => {});
      throw new DeletedAccountError(cred.user.email, deletedRecord);
    }

    const postCheck = canSignInOnThisDevice(
      options?.allowOwnerBypass ? previousAuthUser : null,
      cred.user.email
    );
    if (!postCheck.allowed) {
      if (postCheck.reason === 'device-bound' || postCheck.reason === 'active-session') {
        await signOut(auth).catch(() => {});
      }
      throw new DeviceAlreadyLoggedInError(
        postCheck.message || CUSTOMER_ALREADY_LOGIN_MESSAGE,
        postCheck.boundLock?.email || postCheck.activeLock?.email
      );
    }

    const blockRecord = await fetchUserBlockStatus(cred.user.uid);
    if (blockRecord && isUserCurrentlyBlocked(blockRecord)) {
      await signOut(auth).catch(() => {});
      throw new UserAccountBlockedError(blockRecord, 'login');
    }

    try {
      await claimCustomerDeviceBinding(cred.user);
    } catch (err) {
      if (err instanceof DeviceAlreadyLoggedInError) {
        await signOut(auth).catch(() => {});
        throw err;
      }
      throw err;
    }

    recordActiveDeviceLogin(cred.user);
    await claimRestoredAccountIfAny(cred.user).catch(() => false);
    return cred.user;
  } finally {
    googleSignInAttemptInProgress = false;
  }
}

export async function logoutUser(): Promise<void> {
  const currentUser = auth.currentUser;
  if (isOwnerAdminUser(currentUser)) {
    // Free ONLY this device's active Admin login slot before signing out locally
    await releaseAdminDeviceSession(currentUser).catch(() => {});
  }
  clearBookingRateLimitCache();
  clearActiveDeviceLogin();
  await signOut(auth);
}

let accountDeletionInProgress = false;

export function isAccountDeletionInProgress(): boolean {
  return accountDeletionInProgress;
}

const RECENT_LOGIN_THRESHOLD_MS = 2 * 60 * 1000;

async function reauthenticateForDeletion(currentUser: User): Promise<User> {
  const reauthProvider = new GoogleAuthProvider();
  if (currentUser.email) {
    reauthProvider.setCustomParameters({
      login_hint: currentUser.email,
    });
  } else {
    reauthProvider.setCustomParameters({ prompt: 'select_account' });
  }
  const reauthResult = await reauthenticateWithPopup(currentUser, reauthProvider);
  if (reauthResult.user.uid !== currentUser.uid) {
    throw new Error('auth/user-mismatch');
  }
  return reauthResult.user;
}

async function deleteUserDataAndWriteTombstone(activeUser: User): Promise<void> {
  const uid = activeUser.uid;
  const normalizedEmail = sanitizeText(
    (activeUser.email || '').trim().toLowerCase(),
    BLUEPRINT_LIMITS.email.maxLength
  );
  const deletedDocId = normalizeEmailToDeletedAccountId(normalizedEmail);
  if (!normalizedEmail || !deletedDocId) {
    throw new Error('Verified Google email address is required to permanently delete this account.');
  }

  const userRef = doc(db, 'users', uid);
  const [userSnap, bookingsSnap] = await Promise.all([
    getDoc(userRef),
    getDocs(query(collection(db, 'bookings'), where('userId', '==', uid))),
  ]);

  const userData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : {};
  const fallbackName = sanitizeText(
    activeUser.displayName || normalizedEmail.split('@')[0] || 'Customer',
    BLUEPRINT_LIMITS.fullName.maxLength
  );
  const archivedName =
    sanitizeText(
      String(userData.fullName || fallbackName || 'Customer'),
      BLUEPRINT_LIMITS.fullName.maxLength
    ) || 'Customer';
  const archivedPhone = sanitizeText(
    String(userData.phoneNumber || ''),
    BLUEPRINT_LIMITS.phoneNumber.maxLength
  );
  const originalCreatedAtMs = toMillis(userData.createdAt) ?? Date.now();

  const archivedBookings: ArchivedBookingSnapshot[] = bookingsSnap.docs
    .slice(0, MAX_ARCHIVED_BOOKINGS_PER_USER)
    .map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return sanitizeArchivedBookingSnapshot(
        raw,
        d.id,
        toMillis(raw.createdAt) ?? 0,
        toMillis(raw.updatedAt) ?? 0
      );
    });

  const refsToDelete = [
    ...bookingsSnap.docs.map((d) => d.ref),
    userRef,
  ];
  const tombstoneRef = doc(db, 'deleted_accounts', deletedDocId);
  const archiveRef = doc(db, 'deleted_user_archives', deletedDocId);

  const tombstonePayload = {
    id: deletedDocId,
    email: normalizedEmail,
    deletedUid: uid,
    deletedAt: serverTimestamp(),
  };

  const archivePayload = {
    id: deletedDocId,
    email: normalizedEmail,
    deletedUid: uid,
    fullName: archivedName,
    phoneNumber: archivedPhone,
    originalCreatedAtMs,
    deletedAt: serverTimestamp(),
    bookingCount: archivedBookings.length,
    archivedBookings,
  };

  if (refsToDelete.length <= 398) {
    const batch = writeBatch(db);
    for (const ref of refsToDelete) {
      batch.delete(ref);
    }
    batch.set(tombstoneRef, tombstonePayload);
    batch.set(archiveRef, archivePayload);
    await batch.commit();
    return;
  }

  for (let i = 0; i < refsToDelete.length; i += 398) {
    const chunk = refsToDelete.slice(i, i + 398);
    const isFinalChunk = i + 398 >= refsToDelete.length;
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    if (isFinalChunk) {
      batch.set(tombstoneRef, tombstonePayload);
      batch.set(archiveRef, archivePayload);
    }
    await batch.commit();
  }
}

export async function deleteCurrentUserAccount(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No signed-in account found. Please log in first.');
  }
  if (isOwnerAdminUser(currentUser)) {
    throw new Error('The primary store owner admin account cannot be deleted here.');
  }

  const uid = currentUser.uid;
  accountDeletionInProgress = true;

  try {
    // 1. Ensure fresh Google verification BEFORE touching Firestore so tombstone + Auth deletion complete cleanly
    const lastSignInRaw = currentUser.metadata?.lastSignInTime;
    const lastSignInMs = lastSignInRaw ? Date.parse(lastSignInRaw) : 0;
    let activeUser = currentUser;

    if (
      !lastSignInMs ||
      Number.isNaN(lastSignInMs) ||
      Date.now() - lastSignInMs > RECENT_LOGIN_THRESHOLD_MS
    ) {
      activeUser = await reauthenticateForDeletion(currentUser);
    }

    if (!activeUser.emailVerified || !activeUser.email) {
      throw new Error('A verified Google email address is required to delete your account.');
    }

    // 2. Release backend customer device binding and atomically delete bookings/profile + write tombstone
    await releaseCustomerDeviceBindingForAccountDeletion(activeUser).catch(() => {});
    try {
      await deleteUserDataAndWriteTombstone(activeUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }

    // 3. Permanently remove Firebase Authentication user account
    try {
      await deleteUser(activeUser);
    } catch (err) {
      const authCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (authCode === 'auth/requires-recent-login') {
        const reauthed = await reauthenticateForDeletion(activeUser);
        await deleteUser(reauthed);
      } else {
        throw err;
      }
    }

    // 4. Wipe all local auth caches, rate-limit cache, device locks, and sign out cleanly
    inFlightProfileSyncs.delete(uid);
    clearBookingRateLimitCache(uid);
    clearBookingRateLimit(uid);
    clearDeviceLockAfterAccountDeletion();
    await signOut(auth).catch(() => {});
  } finally {
    accountDeletionInProgress = false;
  }
}

const inFlightProfileSyncs = new Map<string, Promise<UserProfile>>();

async function syncUserProfileInternal(
  user: User,
  overrides?: { fullName?: string; phoneNumber?: string },
  options?: { skipPreChecks?: boolean }
): Promise<UserProfile> {
  const fallback = buildUserProfileFromAuth(user);
  const safeEmail = fallback.email;
  const rawName = sanitizeText(
    overrides?.fullName || fallback.fullName,
    BLUEPRINT_LIMITS.fullName.maxLength
  );
  const defaultName =
    rawName ||
    sanitizeText(
      safeEmail.split('@')[0] || 'Customer',
      BLUEPRINT_LIMITS.fullName.maxLength
    ) ||
    'Customer';
  const defaultPhone = sanitizeText(
    overrides?.phoneNumber || '',
    BLUEPRINT_LIMITS.phoneNumber.maxLength
  );
  const ownerAdmin = isOwnerAdminUser(user);
  const role: UserProfile['role'] = ownerAdmin ? 'admin' : 'customer';

  // Firestore security rules mandate verified Google accounts for user profile writes
  if (!user.emailVerified) {
    return {
      ...fallback,
      fullName: defaultName,
      phoneNumber: defaultPhone,
      role: 'customer',
    };
  }

  // Never attempt customer profile writes when this Gmail was permanently deleted or is blocked
  if (!ownerAdmin && !options?.skipPreChecks) {
    const [deletedRecord, blockRecord] = await Promise.all([
      fetchDeletedAccountStatus(safeEmail),
      fetchUserBlockStatus(user.uid),
    ]);
    if (deletedRecord) {
      throw new DeletedAccountError(safeEmail, deletedRecord);
    }
    if (blockRecord && isUserCurrentlyBlocked(blockRecord)) {
      if (overrides?.fullName || overrides?.phoneNumber !== undefined) {
        throw new UserAccountBlockedError(blockRecord, 'booking');
      }
      return {
        ...fallback,
        fullName: defaultName,
        phoneNumber: defaultPhone,
        role: 'customer',
      };
    }
    await claimRestoredAccountIfAny(user).catch(() => false);
  }

  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        fullName: defaultName,
        email: safeEmail,
        phoneNumber: defaultPhone,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        fullName: defaultName,
        email: safeEmail,
        phoneNumber: defaultPhone,
        role,
      };
    }

    const data = existingSnap.data();
    const expectedRole: UserProfile['role'] = ownerAdmin ? 'admin' : 'customer';
    const existingName =
      typeof data.fullName === 'string' && data.fullName.trim()
        ? sanitizeText(data.fullName, BLUEPRINT_LIMITS.fullName.maxLength)
        : '';
    const existingPhone =
      typeof data.phoneNumber === 'string' ? data.phoneNumber : '';
    const nextName = ownerAdmin
      ? 'Gurudev'
      : overrides?.fullName
      ? sanitizeText(overrides.fullName, BLUEPRINT_LIMITS.fullName.maxLength) ||
        defaultName
      : existingName || defaultName;
    const nextPhone =
      overrides?.phoneNumber !== undefined
        ? sanitizeText(overrides.phoneNumber, BLUEPRINT_LIMITS.phoneNumber.maxLength)
        : existingPhone;
    const needsRoleCorrection = data.role !== expectedRole;
    const needsOwnerNameCorrection = ownerAdmin && data.fullName !== 'Gurudev';
    const hasFieldChange = nextName !== existingName || nextPhone !== existingPhone;

    if (hasFieldChange || needsRoleCorrection || needsOwnerNameCorrection) {
      await updateDoc(userRef, {
        fullName: nextName,
        phoneNumber: nextPhone,
        role: expectedRole,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      fullName: nextName,
      email: (data.email as string) || safeEmail,
      phoneNumber: nextPhone,
      role: expectedRole,
      createdAtMs: toMillis(data.createdAt),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch (error) {
    const errCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const errMsg = error instanceof Error ? error.message : String(error);
    if (
      !ownerAdmin &&
      (errCode === 'permission-denied' ||
        errMsg.includes('Missing or insufficient permissions'))
    ) {
      const [latestDeleted, latestBlock] = await Promise.all([
        fetchDeletedAccountStatus(safeEmail),
        fetchUserBlockStatus(user.uid),
      ]);
      if (latestDeleted) {
        throw new DeletedAccountError(safeEmail, latestDeleted);
      }
      if (latestBlock && isUserCurrentlyBlocked(latestBlock)) {
        if (overrides?.fullName || overrides?.phoneNumber !== undefined) {
          throw new UserAccountBlockedError(latestBlock, 'booking');
        }
        return {
          ...fallback,
          fullName: defaultName,
          phoneNumber: defaultPhone,
          role: 'customer',
        };
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUserProfile(
  user: User,
  overrides?: { fullName?: string; phoneNumber?: string },
  options?: { skipPreChecks?: boolean }
): Promise<UserProfile> {
  if (overrides?.fullName !== undefined || overrides?.phoneNumber !== undefined) {
    return syncUserProfileInternal(user, overrides, options);
  }
  const existingPromise = inFlightProfileSyncs.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }
  const promise = syncUserProfileInternal(user, undefined, options).finally(() => {
    inFlightProfileSyncs.delete(user.uid);
  });
  inFlightProfileSyncs.set(user.uid, promise);
  return promise;
}

function mapPhoneDoc(raw: Record<string, unknown>): Phone {
  const specsRaw = (raw.specs || {}) as Record<string, unknown>;
  return {
    id: String(raw.id || ''),
    name: String(raw.name || ''),
    brand: String(raw.brand || ''),
    price: Number(raw.price || 0),
    imageUrl: String(raw.imageUrl || ''),
    status: raw.status === 'Out of Stock' ? 'Out of Stock' : 'Available',
    published: Boolean(raw.published),
    featured: Boolean(raw.featured),
    specs: {
      display: String(specsRaw.display || ''),
      processor: String(specsRaw.processor || ''),
      ramStorage: String(specsRaw.ramStorage || ''),
      camera: String(specsRaw.camera || ''),
      ...(typeof specsRaw.frontCamera === 'string' && specsRaw.frontCamera.trim()
        ? { frontCamera: specsRaw.frontCamera.trim() }
        : {}),
      battery: String(specsRaw.battery || ''),
      ...(typeof specsRaw.network === 'string' && specsRaw.network.trim()
        ? { network: specsRaw.network.trim() }
        : {}),
      os: String(specsRaw.os || ''),
      color: String(specsRaw.color || ''),
      ...(typeof specsRaw.fingerprintSensor === 'string' && specsRaw.fingerprintSensor.trim()
        ? { fingerprintSensor: specsRaw.fingerprintSensor.trim() }
        : {}),
      ...(typeof specsRaw.waterDustResistance === 'string' && specsRaw.waterDustResistance.trim()
        ? { waterDustResistance: specsRaw.waterDustResistance.trim() }
        : {}),
      ...(typeof specsRaw.otherFeatures === 'string' && specsRaw.otherFeatures.trim()
        ? { otherFeatures: specsRaw.otherFeatures.trim() }
        : {}),
    },
    createdAtMs: toMillis(raw.createdAt),
    updatedAtMs: toMillis(raw.updatedAt),
  };
}

function mapBookingDoc(
  raw: Record<string, unknown>,
  options?: { hasPendingWrites?: boolean; cutoffMs?: number | null }
): Booking {
  const createdAtMs =
    raw.createdAt instanceof Timestamp
      ? raw.createdAt.toMillis()
      : options?.hasPendingWrites
      ? Math.max(Date.now(), (options?.cutoffMs ?? 0) + 1000)
      : 0;
  return {
    id: String(raw.id || ''),
    userId: String(raw.userId || ''),
    phoneId: String(raw.phoneId || ''),
    phoneName: String(raw.phoneName || ''),
    phonePrice: Number(raw.phonePrice || 0),
    phoneImageUrl: String(raw.phoneImageUrl || ''),
    ...(typeof raw.phoneBrand === 'string' && raw.phoneBrand.trim()
      ? { phoneBrand: raw.phoneBrand.trim() }
      : {}),
    ...(typeof raw.phoneRamStorage === 'string' && raw.phoneRamStorage.trim()
      ? { phoneRamStorage: raw.phoneRamStorage.trim() }
      : {}),
    ...(typeof raw.phoneColor === 'string' && raw.phoneColor.trim()
      ? { phoneColor: raw.phoneColor.trim() }
      : {}),
    customerName: String(raw.customerName || ''),
    mobileNumber: String(raw.mobileNumber || ''),
    bookingDate: String(raw.bookingDate || ''),
    bookingTime: String(raw.bookingTime || ''),
    status: normalizeBookingStatus(raw.status),
    createdAtMs,
    updatedAtMs: toMillis(raw.updatedAt) ?? Date.now(),
  };
}

function reportSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string,
  onError?: (err: Error) => void
) {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (wrapped) {
    if (onError && wrapped instanceof Error) {
      onError(wrapped);
    }
  }
}

export function subscribePublishedPhones(
  onData: (phones: Phone[], hasRemoteDocs: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'phones';
  const q = query(collection(db, path), where('published', '==', true), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPhoneDoc(d.data()))
        .sort(
          (a, b) =>
            (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
            a.name.localeCompare(b.name)
        );
      onData(list, snap.docs.length > 0);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export function subscribeAllPhones(
  onData: (phones: Phone[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'phones';
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPhoneDoc(d.data()))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function seedDefaultPhonesIfEmpty(): Promise<number> {
  const path = 'phones';
  try {
    const existing = await getDocs(query(collection(db, path), limit(1)));
    if (!existing.empty) return 0;

    for (const phone of DEFAULT_PHONES) {
      await setDoc(doc(db, path, phone.id), {
        id: phone.id,
        name: sanitizeText(phone.name, BLUEPRINT_LIMITS.phoneName.maxLength),
        brand: sanitizeText(phone.brand, BLUEPRINT_LIMITS.brand.maxLength),
        price: Math.round(phone.price),
        imageUrl: sanitizeText(phone.imageUrl, BLUEPRINT_LIMITS.imageUrl.maxLength),
        status: phone.status,
        published: phone.published,
        featured: phone.featured,
        specs: {
          display: sanitizeText(phone.specs.display, BLUEPRINT_LIMITS.specs.display),
          processor: sanitizeText(phone.specs.processor, BLUEPRINT_LIMITS.specs.processor),
          ramStorage: sanitizeText(phone.specs.ramStorage, BLUEPRINT_LIMITS.specs.ramStorage),
          camera: sanitizeText(phone.specs.camera, BLUEPRINT_LIMITS.specs.camera),
          battery: sanitizeText(phone.specs.battery, BLUEPRINT_LIMITS.specs.battery),
          os: sanitizeText(phone.specs.os, BLUEPRINT_LIMITS.specs.os),
          color: sanitizeText(phone.specs.color, BLUEPRINT_LIMITS.specs.color),
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return DEFAULT_PHONES.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertPhone(phone: Phone, isNew: boolean): Promise<void> {
  const safeImageUrl = sanitizeText(phone.imageUrl, BLUEPRINT_LIMITS.imageUrl.maxLength);
  if (!isValidSafeImageUrl(safeImageUrl)) {
    throw new Error('Provide a valid HTTPS photo URL, store preset, or JPEG/PNG/WebP upload.');
  }

  const path = `phones/${phone.id}`;
  const ref = doc(db, 'phones', phone.id);
  const frontCamera = sanitizeText(phone.specs.frontCamera || '', BLUEPRINT_LIMITS.specs.frontCamera);
  const network = sanitizeText(phone.specs.network || '', BLUEPRINT_LIMITS.specs.network);
  const fingerprintSensor = sanitizeText(
    phone.specs.fingerprintSensor || '',
    BLUEPRINT_LIMITS.specs.fingerprintSensor
  );
  const waterDustResistance = sanitizeText(
    phone.specs.waterDustResistance || '',
    BLUEPRINT_LIMITS.specs.waterDustResistance
  );
  const otherFeatures = sanitizeText(
    phone.specs.otherFeatures || '',
    BLUEPRINT_LIMITS.specs.otherFeatures
  );

  const sanitizedPayload = {
    id: phone.id,
    name: sanitizeText(phone.name, BLUEPRINT_LIMITS.phoneName.maxLength),
    brand: sanitizeText(phone.brand, BLUEPRINT_LIMITS.brand.maxLength),
    price: Math.min(
      BLUEPRINT_LIMITS.price.max,
      Math.max(BLUEPRINT_LIMITS.price.min, Math.round(phone.price))
    ),
    imageUrl: safeImageUrl,
    status: phone.status,
    published: phone.published,
    featured: phone.featured,
    specs: {
      display: sanitizeText(phone.specs.display, BLUEPRINT_LIMITS.specs.display),
      processor: sanitizeText(phone.specs.processor, BLUEPRINT_LIMITS.specs.processor),
      ramStorage: sanitizeText(phone.specs.ramStorage, BLUEPRINT_LIMITS.specs.ramStorage),
      camera: sanitizeText(phone.specs.camera, BLUEPRINT_LIMITS.specs.camera),
      ...(frontCamera ? { frontCamera } : {}),
      battery: sanitizeText(phone.specs.battery, BLUEPRINT_LIMITS.specs.battery),
      ...(network ? { network } : {}),
      os: sanitizeText(phone.specs.os, BLUEPRINT_LIMITS.specs.os),
      color: sanitizeText(phone.specs.color, BLUEPRINT_LIMITS.specs.color),
      ...(fingerprintSensor ? { fingerprintSensor } : {}),
      ...(waterDustResistance ? { waterDustResistance } : {}),
      ...(otherFeatures ? { otherFeatures } : {}),
    },
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        ...sanitizedPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, sanitizedPayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deletePhoneDoc(phoneId: string): Promise<void> {
  const path = `phones/${phoneId}`;
  try {
    await deleteDoc(doc(db, 'phones', phoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const BOOKING_CUTOFF_DOC_ID = 'booking_cutoff_v1';
const BOOKING_CUTOFF_STORAGE_KEY = 'gms_booking_cutoff_ms_v1';
let cachedBookingCutoffMs: number | null = (() => {
  try {
    const raw = globalThis?.localStorage?.getItem(BOOKING_CUTOFF_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
})();
let inFlightCutoffPromise: Promise<number | null> | null = null;
const purgedLegacyBookingIds = new Set<string>();

function persistBookingCutoffMs(ms: number): void {
  cachedBookingCutoffMs = ms;
  try {
    globalThis?.localStorage?.setItem(BOOKING_CUTOFF_STORAGE_KEY, String(ms));
  } catch {
    // Ignore storage write errors
  }
}

export async function ensureBookingCutoffMs(): Promise<number | null> {
  if (cachedBookingCutoffMs !== null) {
    return cachedBookingCutoffMs;
  }
  if (!auth.currentUser?.emailVerified) {
    return null;
  }
  if (inFlightCutoffPromise) {
    return inFlightCutoffPromise;
  }

  inFlightCutoffPromise = (async () => {
    const cutoffRef = doc(db, 'store_meta', BOOKING_CUTOFF_DOC_ID);
    try {
      const existingSnap = await getDoc(cutoffRef);
      if (existingSnap.exists()) {
        const ts = existingSnap.data()?.cutoffAt;
        if (ts instanceof Timestamp) {
          persistBookingCutoffMs(ts.toMillis());
          return cachedBookingCutoffMs;
        }
      }

      try {
        await setDoc(cutoffRef, {
          id: BOOKING_CUTOFF_DOC_ID,
          cutoffAt: serverTimestamp(),
        });
      } catch {
        // Another concurrent verified session may have just created the immutable cutoff doc
      }

      const confirmedSnap = await getDocFromServer(cutoffRef);
      if (confirmedSnap.exists()) {
        const ts = confirmedSnap.data()?.cutoffAt;
        if (ts instanceof Timestamp) {
          persistBookingCutoffMs(ts.toMillis());
          return cachedBookingCutoffMs;
        }
      }
      return null;
    } catch (err) {
      if (!IS_PROD_ENV) {
        console.warn('Could not resolve booking cutoff timestamp:', err);
      }
      return null;
    }
  })().finally(() => {
    inFlightCutoffPromise = null;
  });

  return inFlightCutoffPromise;
}

export async function purgeLegacyBookingsBeforeCutoff(
  cutoffMs: number | null
): Promise<number> {
  if (!isOwnerAdminUser(auth.currentUser) || cutoffMs === null) {
    return 0;
  }
  const path = 'bookings';
  try {
    const snap = await getDocs(query(collection(db, path), limit(500)));
    let deletedCount = 0;
    for (const d of snap.docs) {
      if (d.metadata.hasPendingWrites) continue;
      const rawCreatedAt = d.data()?.createdAt;
      const docCreatedAtMs = rawCreatedAt instanceof Timestamp ? rawCreatedAt.toMillis() : 0;
      if (isBookingBeforeCutoff(docCreatedAtMs, cutoffMs)) {
        purgedLegacyBookingIds.add(d.id);
        await deleteDoc(doc(db, path, d.id));
        deletedCount += 1;
      }
    }
    return deletedCount;
  } catch (err) {
    if (!IS_PROD_ENV) {
      console.warn('Legacy booking cleanup skipped:', err);
    }
    return 0;
  }
}

interface CachedBookingRateLimit {
  exists: boolean;
  lastBookingAtMs: number;
  windowStartAtMs: number;
  windowTs: Timestamp | null;
  countInWindow: number;
  needsServerWindowSync?: boolean;
  fetchedAtMs: number;
}

const bookingRateLimitCache = new Map<string, CachedBookingRateLimit>();
const inFlightRateLimitFetches = new Map<string, Promise<CachedBookingRateLimit>>();
const inFlightBookingUsers = new Set<string>();
const RATE_LIMIT_CACHE_TTL_MS = 10 * 60 * 1000;

export function clearBookingRateLimitCache(userId?: string): void {
  if (userId) {
    bookingRateLimitCache.delete(userId);
    inFlightRateLimitFetches.delete(userId);
    return;
  }
  bookingRateLimitCache.clear();
  inFlightRateLimitFetches.clear();
}

export async function prefetchBookingRateLimit(
  userId: string,
  options?: { forceRefresh?: boolean }
): Promise<CachedBookingRateLimit | null> {
  const safeUid = userId.trim();
  if (!safeUid || !auth.currentUser?.emailVerified || auth.currentUser.uid !== safeUid) {
    return null;
  }

  const cached = bookingRateLimitCache.get(safeUid);
  if (
    !options?.forceRefresh &&
    cached &&
    !cached.needsServerWindowSync &&
    Date.now() - cached.fetchedAtMs < RATE_LIMIT_CACHE_TTL_MS
  ) {
    return cached;
  }

  const existingFetch = inFlightRateLimitFetches.get(safeUid);
  if (existingFetch) {
    return existingFetch;
  }

  const fetchPromise = (async (): Promise<CachedBookingRateLimit> => {
    const rateLimitRef = doc(db, 'booking_rate_limits', safeUid);
    let rateSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
    try {
      rateSnap = options?.forceRefresh
        ? await getDocFromServer(rateLimitRef)
        : await getDoc(rateLimitRef);
    } catch {
      try {
        rateSnap = await getDoc(rateLimitRef);
      } catch {
        rateSnap = null;
      }
    }

    const raw = (rateSnap?.exists() ? rateSnap.data() : null) as Record<string, unknown> | null;
    const lastTs = raw?.lastBookingAt;
    const windowTs = raw?.windowStartAt;
    const entry: CachedBookingRateLimit =
      raw && lastTs instanceof Timestamp && windowTs instanceof Timestamp
        ? {
            exists: true,
            lastBookingAtMs: lastTs.toMillis(),
            windowStartAtMs: windowTs.toMillis(),
            windowTs,
            countInWindow: Math.max(1, Number(raw.countInWindow || 1)),
            needsServerWindowSync: false,
            fetchedAtMs: Date.now(),
          }
        : {
            exists: false,
            lastBookingAtMs: 0,
            windowStartAtMs: 0,
            windowTs: null,
            countInWindow: 0,
            needsServerWindowSync: false,
            fetchedAtMs: Date.now(),
          };
    bookingRateLimitCache.set(safeUid, entry);
    return entry;
  })().finally(() => {
    inFlightRateLimitFetches.delete(safeUid);
  });

  inFlightRateLimitFetches.set(safeUid, fetchPromise);
  return fetchPromise;
}

function isFirestorePermissionError(error: unknown): boolean {
  const errCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const errMsg = error instanceof Error ? error.message : String(error);
  return (
    errCode === 'permission-denied' ||
    errMsg.includes('Missing or insufficient permissions') ||
    errMsg.includes('permission-denied')
  );
}

export async function createBookingDoc(
  userId: string,
  phone: Phone,
  form: BookingFormInput,
  options?: { bookingId?: string }
): Promise<Booking> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'No internet connection detected. Please check your mobile data or Wi-Fi and try again.'
    );
  }

  if (inFlightBookingUsers.has(userId)) {
    throw new Error('Your booking is already being processed. Please wait a moment.');
  }

  const rateCheck = checkBookingRateLimit(userId);
  if (!rateCheck.allowed) {
    throw new Error(
      rateCheck.reason || 'Too many booking attempts. Please wait a moment and try again.'
    );
  }

  const formCheck = validateBookingInput(form);
  if (!formCheck.valid) {
    const firstError = Object.values(formCheck.errors)[0] || 'Invalid booking details.';
    throw new Error(firstError);
  }

  const safePhoneImageUrl = sanitizeText(phone.imageUrl, BLUEPRINT_LIMITS.imageUrl.maxLength);
  if (!isValidSafeImageUrl(safePhoneImageUrl)) {
    throw new Error('Selected phone image URL is invalid.');
  }

  const submissionFingerprint = buildBookingSubmissionFingerprint(userId, phone.id, form);
  const duplicateCheck = checkDuplicateBookingFingerprint(submissionFingerprint);
  if (duplicateCheck.isDuplicate) {
    throw new Error(
      'This booking request was already submitted. Please check My Bookings.'
    );
  }

  const candidateId = (options?.bookingId || '').trim();
  const bookingId =
    candidateId && BLUEPRINT_LIMITS.id.pattern.test(candidateId)
      ? candidateId.slice(0, BLUEPRINT_LIMITS.id.maxLength)
      : generateBookingAttemptId();
  const path = `bookings/${bookingId}`;

  const phoneBrand = sanitizeText(phone.brand || '', BLUEPRINT_LIMITS.brand.maxLength);
  const phoneRamStorage = sanitizeText(
    phone.specs?.ramStorage || '',
    BLUEPRINT_LIMITS.specs.ramStorage
  );
  const phoneColor = sanitizeText(
    resolveBookingColor(phone.specs?.color || '', form.selectedColor),
    BLUEPRINT_LIMITS.specs.color
  );
  const bookingPayload = {
    id: bookingId,
    userId,
    phoneId: phone.id,
    phoneName: sanitizeText(phone.name, BLUEPRINT_LIMITS.phoneName.maxLength),
    phonePrice: Math.round(phone.price),
    phoneImageUrl: safePhoneImageUrl,
    ...(phoneBrand ? { phoneBrand } : {}),
    ...(phoneRamStorage ? { phoneRamStorage } : {}),
    ...(phoneColor ? { phoneColor } : {}),
    customerName: sanitizeText(form.customerName, BLUEPRINT_LIMITS.customerName.maxLength),
    mobileNumber: sanitizeText(form.mobileNumber, BLUEPRINT_LIMITS.mobileNumber.maxLength),
    bookingDate: sanitizeText(form.bookingDate, BLUEPRINT_LIMITS.bookingDate.maxLength),
    bookingTime: sanitizeText(form.bookingTime, BLUEPRINT_LIMITS.bookingTime.maxLength),
    status: 'Pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  inFlightBookingUsers.add(userId);
  try {
    const rateLimitRef = doc(db, 'booking_rate_limits', userId);
    let rateState = await prefetchBookingRateLimit(userId);
    if (rateState?.needsServerWindowSync) {
      rateState = await prefetchBookingRateLimit(userId, { forceRefresh: true });
    }

    const commitWithRateState = async (
      currentRate: CachedBookingRateLimit | null
    ): Promise<Booking> => {
      const ratePlan = computeServerBookingRateLimitPlan(
        currentRate?.exists && currentRate.windowTs
          ? {
              lastBookingAtMs: currentRate.lastBookingAtMs,
              windowStartAtMs: currentRate.windowStartAtMs,
              countInWindow: currentRate.countInWindow,
            }
          : null
      );

      if (!ratePlan.allowed) {
        throw new Error('reason' in ratePlan ? ratePlan.reason : 'Booking rate limit reached.');
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'bookings', bookingId), bookingPayload);
      if (ratePlan.mode === 'create') {
        batch.set(rateLimitRef, {
          userId,
          lastBookingAt: serverTimestamp(),
          windowStartAt: serverTimestamp(),
          countInWindow: 1,
          updatedAt: serverTimestamp(),
        });
      } else if (ratePlan.mode === 'reset') {
        batch.update(rateLimitRef, {
          lastBookingAt: serverTimestamp(),
          windowStartAt: serverTimestamp(),
          countInWindow: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(rateLimitRef, {
          lastBookingAt: serverTimestamp(),
          windowStartAt: currentRate!.windowTs!,
          countInWindow: ratePlan.nextCount,
          updatedAt: serverTimestamp(),
        });
      }

      // Await authoritative server commit confirmation before returning success
      await batch.commit();

      const nowMs = Date.now();
      recordBookingAttempt(userId, nowMs);
      recordBookingFingerprint(submissionFingerprint, bookingId, nowMs);

      if (ratePlan.mode === 'increment' && currentRate?.windowTs) {
        bookingRateLimitCache.set(userId, {
          exists: true,
          lastBookingAtMs: nowMs,
          windowStartAtMs: currentRate.windowStartAtMs,
          windowTs: currentRate.windowTs,
          countInWindow: ratePlan.nextCount,
          needsServerWindowSync: false,
          fetchedAtMs: nowMs,
        });
      } else {
        bookingRateLimitCache.set(userId, {
          exists: true,
          lastBookingAtMs: nowMs,
          windowStartAtMs: nowMs,
          windowTs: null,
          countInWindow: 1,
          needsServerWindowSync: true,
          fetchedAtMs: nowMs,
        });
        // Non-blocking background sync so exact server windowStartAt Timestamp is warm before next booking
        void prefetchBookingRateLimit(userId, { forceRefresh: true }).catch(() => {});
      }

      const optimisticTs = Math.max(nowMs, (cachedBookingCutoffMs ?? 0) + 1000);
      return {
        ...bookingPayload,
        createdAtMs: optimisticTs,
        updatedAtMs: optimisticTs,
      };
    };

    try {
      return await commitWithRateState(rateState);
    } catch (error) {
      // 1. Idempotent recovery: if retrying after a flaky mobile network drop, check whether this exact bookingId was already saved on server
      if (options?.bookingId) {
        try {
          const existingBookingSnap = await getDoc(doc(db, 'bookings', bookingId));
          if (existingBookingSnap.exists()) {
            const existingData = existingBookingSnap.data() as Record<string, unknown>;
            if (String(existingData.userId || '') === userId) {
              recordBookingAttempt(userId);
              recordBookingFingerprint(submissionFingerprint, bookingId);
              void prefetchBookingRateLimit(userId, { forceRefresh: true }).catch(() => {});
              return mapBookingDoc(existingData, { cutoffMs: cachedBookingCutoffMs });
            }
          }
        } catch {
          // Document does not exist or cannot be read — proceed to error handling
        }
      }

      // 2. If server rejected with permission-denied, run parallel diagnostics and retry once if cached rate-limit was stale
      if (isFirestorePermissionError(error)) {
        const isAdminUser = isOwnerAdminUser(auth.currentUser);
        const [deletedRecord, blockRecord, freshRate] = await Promise.all([
          isAdminUser
            ? Promise.resolve(null)
            : fetchDeletedAccountStatus(auth.currentUser?.email),
          isAdminUser ? Promise.resolve(null) : fetchUserBlockStatus(userId),
          prefetchBookingRateLimit(userId, { forceRefresh: true }).catch(() => null),
        ]);

        if (deletedRecord) {
          throw new DeletedAccountError(auth.currentUser?.email, deletedRecord);
        }
        if (blockRecord && isUserCurrentlyBlocked(blockRecord)) {
          throw new UserAccountBlockedError(blockRecord, 'booking');
        }

        if (freshRate) {
          const freshPlan = computeServerBookingRateLimitPlan(
            freshRate.exists && freshRate.windowTs
              ? {
                  lastBookingAtMs: freshRate.lastBookingAtMs,
                  windowStartAtMs: freshRate.windowStartAtMs,
                  countInWindow: freshRate.countInWindow,
                }
              : null
          );
          if (!freshPlan.allowed) {
            throw new Error('reason' in freshPlan ? freshPlan.reason : 'Booking rate limit reached.');
          }

          const cacheWasStale =
            !rateState ||
            rateState.exists !== freshRate.exists ||
            rateState.countInWindow !== freshRate.countInWindow ||
            rateState.windowStartAtMs !== freshRate.windowStartAtMs;
          if (cacheWasStale) {
            try {
              return await commitWithRateState(freshRate);
            } catch (retryError) {
              handleFirestoreError(retryError, OperationType.CREATE, path);
            }
          }
        }
      }

      if (
        error instanceof DeletedAccountError ||
        error instanceof UserAccountBlockedError
      ) {
        throw error;
      }

      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } finally {
    inFlightBookingUsers.delete(userId);
  }
}

export function subscribeUserBookings(
  userId: string,
  onData: (bookings: Booking[]) => void,
  onError?: (err: Error) => void,
  cutoffMs: number | null = cachedBookingCutoffMs
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), where('userId', '==', userId), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs
        .map((d) =>
          mapBookingDoc(d.data(), {
            hasPendingWrites: d.metadata.hasPendingWrites,
            cutoffMs,
          })
        )
        .filter((b) => b.userId === userId);
      const list = filterBookingsByCutoff(mapped, cutoffMs).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

const migratedLegacyBookingIds = new Set<string>();

export async function reconcileLegacyAcceptedBookings(
  cutoffMs: number | null = cachedBookingCutoffMs
): Promise<number> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    return 0;
  }
  const path = 'bookings';
  try {
    const q = query(collection(db, path), where('status', '==', 'Accepted'), limit(200));
    const snap = await getDocs(q);
    let updatedCount = 0;
    for (const d of snap.docs) {
      const rawCreatedAt = d.data()?.createdAt;
      const docCreatedAtMs = rawCreatedAt instanceof Timestamp ? rawCreatedAt.toMillis() : 0;
      if (isBookingBeforeCutoff(docCreatedAtMs, cutoffMs)) {
        continue;
      }
      migratedLegacyBookingIds.add(d.id);
      await updateDoc(doc(db, path, d.id), {
        status: 'Confirm Booking',
        updatedAt: serverTimestamp(),
      });
      updatedCount += 1;
    }
    return updatedCount;
  } catch (err) {
    if (!IS_PROD_ENV) {
      console.warn('Legacy Accepted booking status reconciliation skipped:', err);
    }
    return 0;
  }
}

export function subscribeAllBookings(
  onData: (bookings: Booking[]) => void,
  onError?: (err: Error) => void,
  cutoffMs: number | null = cachedBookingCutoffMs
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) =>
        mapBookingDoc(d.data(), {
          hasPendingWrites: d.metadata.hasPendingWrites,
          cutoffMs,
        })
      );
      const list = filterBookingsByCutoff(mapped, cutoffMs).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function updateBookingStatusDoc(
  bookingId: string,
  status: BookingStatus
): Promise<void> {
  const path = `bookings/${bookingId}`;
  const normalizedStatus = normalizeBookingStatus(status);
  if (normalizedStatus !== 'Cancelled' && !isOwnerAdminUser(auth.currentUser)) {
    throw new Error('Only the verified store owner can update booking status.');
  }
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status: normalizedStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), where('role', '==', 'customer'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const raw = d.data();
        return {
          uid: String(raw.uid || d.id),
          fullName: String(raw.fullName || ''),
          email: String(raw.email || ''),
          phoneNumber: String(raw.phoneNumber || ''),
          role: raw.role === 'admin' ? 'admin' : 'customer',
          createdAtMs: toMillis(raw.createdAt),
          updatedAtMs: toMillis(raw.updatedAt),
        } satisfies UserProfile;
      });
      const list = filterCustomerUsers(mapped, ADMIN_EMAIL, LEGACY_ADMIN_EMAIL).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function reconcileLegacyAdminAccess(): Promise<string[]> {
  if (!isOwnerAdminUser(auth.currentUser)) {
    return [];
  }
  const path = 'users';
  try {
    const q = query(collection(db, path), where('email', '==', LEGACY_ADMIN_EMAIL));
    const snap = await getDocs(q);
    const legacyUids: string[] = [];

    for (const d of snap.docs) {
      const raw = d.data();
      const uid = String(raw.uid || d.id);
      if (uid) {
        legacyUids.push(uid);
      }
      if (raw.role !== 'customer') {
        await updateDoc(doc(db, path, d.id), {
          role: 'customer',
          updatedAt: serverTimestamp(),
        });
      }
    }
    return legacyUids;
  } catch (err) {
    if (!IS_PROD_ENV) {
      console.warn('Legacy admin role reconciliation skipped:', err);
    }
    return [];
  }
}

function mapBannerDoc(raw: Record<string, unknown>): Banner {
  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    subtitle: String(raw.subtitle || ''),
    description: String(raw.description || ''),
    ctaLabel: String(raw.ctaLabel || 'Book Now'),
    brandTag: String(raw.brandTag || ''),
    targetBrand: String(raw.targetBrand || ''),
    imageUrl: String(raw.imageUrl || ''),
    active: Boolean(raw.active),
    sortOrder: Number.isFinite(Number(raw.sortOrder)) ? Number(raw.sortOrder) : 0,
    createdAtMs: toMillis(raw.createdAt),
    updatedAtMs: toMillis(raw.updatedAt),
  };
}

export function subscribeActiveBanners(
  onData: (banners: Banner[], hasRemoteDocs: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'banners';
  const q = query(collection(db, path), where('active', '==', true), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapBannerDoc(d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
      onData(list, snap.docs.length > 0);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export function subscribeAllBanners(
  onData: (banners: Banner[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'banners';
  return onSnapshot(
    query(collection(db, path), limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapBannerDoc(d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder || (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function seedDefaultBannersIfEmpty(): Promise<number> {
  const path = 'banners';
  try {
    const existing = await getDocs(query(collection(db, path), limit(25)));
    const legacyDefaultIds = new Set([
      'banner-iphone-16-pro',
      'banner-galaxy-s24',
      'banner-pixel-9',
      'banner-oneplus-13r',
    ]);
    const isLegacySeedOnly =
      !existing.empty &&
      existing.docs.every((d) => {
        const data = d.data();
        const img = String(data.imageUrl || '');
        return legacyDefaultIds.has(d.id) && img.startsWith('/src/assets/images/');
      });

    if (!existing.empty && !isLegacySeedOnly) return 0;

    if (isLegacySeedOnly) {
      for (const oldId of ['banner-galaxy-s24', 'banner-pixel-9', 'banner-oneplus-13r']) {
        if (existing.docs.some((d) => d.id === oldId)) {
          await deleteDoc(doc(db, path, oldId));
        }
      }
    }

    for (const banner of DEFAULT_BANNERS) {
      await setDoc(doc(db, path, banner.id), {
        id: banner.id,
        title: sanitizeText(banner.title, BLUEPRINT_LIMITS.banner.title.maxLength),
        subtitle: sanitizeText(banner.subtitle, BLUEPRINT_LIMITS.banner.subtitle.maxLength),
        description: sanitizeText(banner.description, BLUEPRINT_LIMITS.banner.description.maxLength),
        ctaLabel: sanitizeText(banner.ctaLabel, BLUEPRINT_LIMITS.banner.ctaLabel.maxLength),
        brandTag: sanitizeText(banner.brandTag, BLUEPRINT_LIMITS.banner.brandTag.maxLength),
        targetBrand: sanitizeText(banner.targetBrand, BLUEPRINT_LIMITS.banner.targetBrand.maxLength),
        imageUrl: sanitizeText(banner.imageUrl, BLUEPRINT_LIMITS.imageUrl.maxLength),
        active: banner.active,
        sortOrder: Math.max(0, Math.min(999, Math.round(banner.sortOrder))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return DEFAULT_BANNERS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertBanner(banner: Banner, isNew: boolean): Promise<void> {
  const safeImageUrl = sanitizeText(banner.imageUrl, BLUEPRINT_LIMITS.imageUrl.maxLength);
  if (!isValidSafeImageUrl(safeImageUrl)) {
    throw new Error('Provide a valid HTTPS banner URL, store preset, or JPEG/PNG/WebP upload.');
  }

  const path = `banners/${banner.id}`;
  const ref = doc(db, 'banners', banner.id);
  const sanitizedPayload = {
    id: banner.id,
    title: sanitizeText(banner.title, BLUEPRINT_LIMITS.banner.title.maxLength),
    subtitle: sanitizeText(banner.subtitle, BLUEPRINT_LIMITS.banner.subtitle.maxLength),
    description: sanitizeText(banner.description, BLUEPRINT_LIMITS.banner.description.maxLength),
    ctaLabel: sanitizeText(banner.ctaLabel, BLUEPRINT_LIMITS.banner.ctaLabel.maxLength),
    brandTag: sanitizeText(banner.brandTag, BLUEPRINT_LIMITS.banner.brandTag.maxLength),
    targetBrand: sanitizeText(banner.targetBrand, BLUEPRINT_LIMITS.banner.targetBrand.maxLength),
    imageUrl: safeImageUrl,
    active: Boolean(banner.active),
    sortOrder: Math.min(
      BLUEPRINT_LIMITS.banner.sortOrder.max,
      Math.max(BLUEPRINT_LIMITS.banner.sortOrder.min, Math.round(banner.sortOrder))
    ),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        ...sanitizedPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, sanitizedPayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteBannerDoc(bannerId: string): Promise<void> {
  const path = `banners/${bannerId}`;
  try {
    await deleteDoc(doc(db, 'banners', bannerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapPhoneBrandDoc(raw: Record<string, unknown>): PhoneBrand {
  return {
    id: String(raw.id || ''),
    name: String(raw.name || ''),
    mark: String(raw.mark || raw.name || ''),
    accentColor: String(raw.accentColor || '#1E3A8A'),
    colors: String(raw.colors || ''),
    active: Boolean(raw.active),
    sortOrder: Number.isFinite(Number(raw.sortOrder)) ? Number(raw.sortOrder) : 0,
    createdAtMs: toMillis(raw.createdAt),
    updatedAtMs: toMillis(raw.updatedAt),
  };
}

export function subscribeActivePhoneBrands(
  onData: (brands: PhoneBrand[], hasRemoteDocs: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'phone_brands';
  const q = query(collection(db, path), where('active', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPhoneBrandDoc(d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(list, snap.docs.length > 0);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export function subscribeAllPhoneBrands(
  onData: (brands: PhoneBrand[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'phone_brands';
  return onSnapshot(
    query(collection(db, path), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapPhoneBrandDoc(d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, path, onError)
  );
}

export async function seedDefaultPhoneBrandsIfEmpty(): Promise<number> {
  const path = 'phone_brands';
  try {
    const existing = await getDocs(query(collection(db, path), limit(1)));
    if (!existing.empty) return 0;

    for (const brand of DEFAULT_PHONE_BRANDS) {
      await setDoc(doc(db, path, brand.id), {
        id: brand.id,
        name: sanitizeText(brand.name, BLUEPRINT_LIMITS.phoneBrand.name.maxLength),
        mark: sanitizeText(brand.mark, BLUEPRINT_LIMITS.phoneBrand.mark.maxLength),
        accentColor: sanitizeText(
          brand.accentColor,
          BLUEPRINT_LIMITS.phoneBrand.accentColor.maxLength
        ),
        colors: sanitizeText(brand.colors, BLUEPRINT_LIMITS.phoneBrand.colors.maxLength),
        active: brand.active,
        sortOrder: Math.max(
          BLUEPRINT_LIMITS.phoneBrand.sortOrder.min,
          Math.min(BLUEPRINT_LIMITS.phoneBrand.sortOrder.max, Math.round(brand.sortOrder))
        ),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return DEFAULT_PHONE_BRANDS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertPhoneBrand(brand: PhoneBrand, isNew: boolean): Promise<void> {
  const path = `phone_brands/${brand.id}`;
  const ref = doc(db, 'phone_brands', brand.id);
  const sanitizedPayload = {
    id: brand.id,
    name: sanitizeText(brand.name, BLUEPRINT_LIMITS.phoneBrand.name.maxLength),
    mark: sanitizeText(brand.mark || brand.name, BLUEPRINT_LIMITS.phoneBrand.mark.maxLength),
    accentColor: sanitizeText(
      brand.accentColor || '#1E3A8A',
      BLUEPRINT_LIMITS.phoneBrand.accentColor.maxLength
    ),
    colors: sanitizeText(brand.colors, BLUEPRINT_LIMITS.phoneBrand.colors.maxLength),
    active: Boolean(brand.active),
    sortOrder: Math.min(
      BLUEPRINT_LIMITS.phoneBrand.sortOrder.max,
      Math.max(BLUEPRINT_LIMITS.phoneBrand.sortOrder.min, Math.round(brand.sortOrder))
    ),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        ...sanitizedPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, sanitizedPayload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deletePhoneBrandDoc(brandId: string): Promise<void> {
  const path = `phone_brands/${brandId}`;
  try {
    await deleteDoc(doc(db, 'phone_brands', brandId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


