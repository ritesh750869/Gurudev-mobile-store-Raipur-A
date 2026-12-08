export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const ADMIN_MAX_FAILED_ATTEMPTS = 5;
export const ADMIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export const BOOKING_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_BOOKINGS_PER_WINDOW = 5;
export const BOOKING_COOLDOWN_MS = 8 * 1000; // 8 seconds between rapid submissions

const ADMIN_LOCKOUT_STORAGE_KEY = 'gms_admin_lockout_v1';
const BOOKING_RATE_STORAGE_KEY = 'gms_booking_rate_v1';

const SAFE_LOCAL_ASSET_PATTERN = /^\/(?:src\/)?assets\/[a-zA-Z0-9_./-]+$/;
const SAFE_DATA_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const SAFE_BLOB_IMAGE_PATTERN = /^blob:(?:https?:\/\/|null\/)[^\s"'<>]+$/;
const BLOCKED_FILENAME_EXTENSIONS = /\.(svg|svgz|html|htm|xhtml|xml|js|mjs|cjs|ts|php|exe|sh|bat)$/i;

export interface ImageFileValidationResult {
  valid: boolean;
  error?: string;
}

export function validateUploadedImageFile(
  file: { type?: string; size?: number; name?: string } | null | undefined
): ImageFileValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select an image file to upload.' };
  }

  const mime = (file.type || '').trim().toLowerCase();
  const fileName = (file.name || '').trim();

  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    ) ||
    (fileName && BLOCKED_FILENAME_EXTENSIONS.test(fileName))
  ) {
    return {
      valid: false,
      error: 'Only JPEG, PNG, and WebP image files are allowed.',
    };
  }

  const size = typeof file.size === 'number' ? file.size : 0;
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: 'Selected image file is empty or invalid.',
    };
  }

  if (size > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      valid: false,
      error: 'Image file size must be 5 MB or less.',
    };
  }

  return { valid: true };
}

const IPV4_HOST_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Match = host.match(IPV4_HOST_PATTERN);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function isValidSafeImageUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length < 5 || trimmed.length > 300000) return false;
  if (/[\u0000-\u001F\u007F"'<>\s]/.test(trimmed)) return false;

  if (SAFE_LOCAL_ASSET_PATTERN.test(trimmed) && !trimmed.includes('..')) {
    return true;
  }

  if (SAFE_DATA_IMAGE_PATTERN.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !isPrivateOrLoopbackHost(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function getSafeDisplayImageUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (isValidSafeImageUrl(trimmed)) return trimmed;
  if (SAFE_BLOB_IMAGE_PATTERN.test(trimmed)) return trimmed;
  return '';
}

const OPTIMIZED_LOCAL_ASSET_MAP: Record<string, string> = {
  '/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.png':
    '/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.webp',
  '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.png':
    '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp',
  '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.png':
    '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.webp',
  '/src/assets/images/hero_flagship_phones_1795585104989.jpg':
    '/src/assets/images/hero_flagship_phones_1795585104989.webp',
  '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg':
    '/src/assets/images/phone_iphone_16_pro_1795585104988.webp',
  '/src/assets/images/phone_galaxy_s24_1795585102758.jpg':
    '/src/assets/images/phone_galaxy_s24_1795585102758.webp',
  '/src/assets/images/phone_pixel_9_1795585105092.jpg':
    '/src/assets/images/phone_pixel_9_1795585105092.webp',
  '/src/assets/images/phone_oneplus_13r_1795585106041.jpg':
    '/src/assets/images/phone_oneplus_13r_1795585106041.webp',
};

const RESPONSIVE_BANNER_SRCSET_MAP: Record<string, string> = {
  '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp':
    '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3-640.webp 640w, /assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3-800.webp 800w, /assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp 1280w',
  '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.webp':
    '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed-640.webp 640w, /assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed-800.webp 800w, /assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.webp 1280w',
};

export function resolveOptimizedDisplayImageUrl(rawUrl: string): string {
  const safe = getSafeDisplayImageUrl(rawUrl);
  if (!safe) return '';
  return OPTIMIZED_LOCAL_ASSET_MAP[safe] || safe;
}

export function resolveResponsiveBannerSrcSet(url: string): string | undefined {
  const optimized = resolveOptimizedDisplayImageUrl(url);
  return RESPONSIVE_BANNER_SRCSET_MAP[optimized];
}

const INTERNAL_TECHNICAL_PATTERN =
  /(?:FirebaseError|Firestore|projects\/|databases\/|documents\/|https?:\/\/|at\s+\w+\s*\(|\bstack\b|\buid\b|authInfo)/i;

function extractInnerFirestoreError(rawError: string): {
  message: string;
  operationType?: string;
  path?: string | null;
} {
  try {
    const parsed = JSON.parse(rawError) as {
      error?: unknown;
      operationType?: unknown;
      path?: unknown;
    };
    if (parsed && typeof parsed.error === 'string') {
      return {
        message: parsed.error,
        operationType:
          typeof parsed.operationType === 'string' ? parsed.operationType : undefined,
        path: typeof parsed.path === 'string' ? parsed.path : null,
      };
    }
  } catch {
    // Raw string message
  }
  return { message: rawError };
}

export function sanitizeUiErrorMessage(rawError: unknown, isProd: boolean): string {
  const raw = rawError instanceof Error ? rawError.message : String(rawError || '');
  if (!raw.trim()) {
    return 'An unexpected error occurred. Please try again.';
  }

  const { message } = extractInnerFirestoreError(raw);
  const trimmedMsg = message.trim();

  if (
    trimmedMsg === CUSTOMER_ALREADY_LOGIN_MESSAGE ||
    trimmedMsg === ADMIN_ALREADY_LOGIN_MESSAGE
  ) {
    return trimmedMsg;
  }

  if (
    message.includes('permission-denied') ||
    message.includes('Missing or insufficient permissions')
  ) {
    return 'Permission denied. Please sign in with a verified Google account matching your access role.';
  }
  if (message.includes('Quota exceeded')) {
    return 'Service daily limit reached. Please try again tomorrow.';
  }
  if (
    message.includes('client is offline') ||
    message.includes('unavailable') ||
    message.includes('network-request-failed') ||
    message.includes('deadline-exceeded') ||
    message.includes('timed out') ||
    message.includes('No internet connection')
  ) {
    return 'Network connection is slow or offline. Please check your internet connection and try again.';
  }

  if (!isProd) {
    return message;
  }

  if (INTERNAL_TECHNICAL_PATTERN.test(message) || message.length > 220) {
    return 'Request could not be completed right now. Please try again.';
  }

  return message;
}

export function formatSafeErrorForBoundary(rawError: string, isProd: boolean): string {
  const { message, operationType, path } = extractInnerFirestoreError(rawError);

  if (!isProd) {
    if (operationType || path) {
      return `Database request could not complete (${operationType || 'read'} on ${path || 'collection'}): ${message}`;
    }
    return message || 'An unexpected error occurred.';
  }

  if (
    message.includes('permission-denied') ||
    message.includes('Missing or insufficient permissions')
  ) {
    return 'Access restricted. Please sign in with a verified account or reload the store.';
  }
  if (
    message.includes('client is offline') ||
    message.includes('unavailable')
  ) {
    return 'Unable to connect to the store database right now. Please check your connection and reload.';
  }

  return 'Something went wrong while loading the store. Please reload the page.';
}

export function redactErrorForConsoleLog(
  errInfo: {
    error: string;
    operationType: string;
    path: string | null;
    authInfo?: unknown;
  },
  isProd: boolean
): string {
  if (!isProd) {
    return JSON.stringify(errInfo);
  }
  return JSON.stringify({
    operationType: errInfo.operationType,
    error: sanitizeUiErrorMessage(errInfo.error, true),
  });
}

export interface AdminLockoutState {
  isLocked: boolean;
  failedAttempts: number;
  remainingAttempts: number;
  lockUntilMs: number;
  remainingMs: number;
}

interface StoredAdminLockout {
  failedAttempts: number;
  lockUntilMs: number;
}

let inMemoryAdminLockout: StoredAdminLockout = {
  failedAttempts: 0,
  lockUntilMs: 0,
};

function readAdminLockoutStorage(): StoredAdminLockout {
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const raw = storage.getItem(ADMIN_LOCKOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredAdminLockout>;
        const failedAttempts =
          typeof parsed.failedAttempts === 'number' &&
          Number.isFinite(parsed.failedAttempts) &&
          parsed.failedAttempts >= 0
            ? Math.floor(parsed.failedAttempts)
            : 0;
        const lockUntilMs =
          typeof parsed.lockUntilMs === 'number' &&
          Number.isFinite(parsed.lockUntilMs) &&
          parsed.lockUntilMs >= 0
            ? parsed.lockUntilMs
            : 0;
        inMemoryAdminLockout = { failedAttempts, lockUntilMs };
        return inMemoryAdminLockout;
      }
    }
  } catch {
    // Fallback to in-memory store when storage is unavailable
  }
  return { ...inMemoryAdminLockout };
}

function writeAdminLockoutStorage(next: StoredAdminLockout): void {
  inMemoryAdminLockout = { ...next };
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      if (next.failedAttempts === 0 && next.lockUntilMs === 0) {
        storage.removeItem(ADMIN_LOCKOUT_STORAGE_KEY);
      } else {
        storage.setItem(ADMIN_LOCKOUT_STORAGE_KEY, JSON.stringify(next));
      }
    }
  } catch {
    // Ignore storage write errors in private/restricted browsers
  }
}

export function getAdminLockoutState(nowMs = Date.now()): AdminLockoutState {
  const stored = readAdminLockoutStorage();

  if (stored.lockUntilMs > 0 && nowMs >= stored.lockUntilMs) {
    const cleared: StoredAdminLockout = { failedAttempts: 0, lockUntilMs: 0 };
    writeAdminLockoutStorage(cleared);
    return {
      isLocked: false,
      failedAttempts: 0,
      remainingAttempts: ADMIN_MAX_FAILED_ATTEMPTS,
      lockUntilMs: 0,
      remainingMs: 0,
    };
  }

  const isLocked = stored.lockUntilMs > nowMs;
  const remainingMs = isLocked ? stored.lockUntilMs - nowMs : 0;
  const remainingAttempts = isLocked
    ? 0
    : Math.max(0, ADMIN_MAX_FAILED_ATTEMPTS - stored.failedAttempts);

  return {
    isLocked,
    failedAttempts: stored.failedAttempts,
    remainingAttempts,
    lockUntilMs: stored.lockUntilMs,
    remainingMs,
  };
}

export function recordFailedAdminAttempt(nowMs = Date.now()): AdminLockoutState {
  const current = getAdminLockoutState(nowMs);
  if (current.isLocked) {
    return current;
  }

  const nextFailed = Math.min(ADMIN_MAX_FAILED_ATTEMPTS, current.failedAttempts + 1);
  const nextLockUntil =
    nextFailed >= ADMIN_MAX_FAILED_ATTEMPTS ? nowMs + ADMIN_LOCKOUT_DURATION_MS : 0;

  writeAdminLockoutStorage({
    failedAttempts: nextFailed,
    lockUntilMs: nextLockUntil,
  });

  return getAdminLockoutState(nowMs);
}

export function resetAdminLockout(): void {
  writeAdminLockoutStorage({ failedAttempts: 0, lockUntilMs: 0 });
}

export function formatLockoutRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

let inMemoryBookingHistory: Record<string, number[]> = {};

function readBookingHistory(userId: string, nowMs: number): number[] {
  let map: Record<string, number[]> = { ...inMemoryBookingHistory };
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const raw = storage.getItem(BOOKING_RATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          map = Object.fromEntries(
            Object.entries(parsed).map(([k, v]) => [
              k,
              Array.isArray(v)
                ? v.filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts))
                : [],
            ])
          );
          inMemoryBookingHistory = map;
        }
      }
    }
  } catch {
    // Use in-memory history
  }

  const list = map[userId] || [];
  return list.filter((ts) => ts <= nowMs && nowMs - ts < BOOKING_RATE_WINDOW_MS);
}

function writeBookingHistory(userId: string, timestamps: number[]): void {
  if (timestamps.length === 0) {
    delete inMemoryBookingHistory[userId];
  } else {
    inMemoryBookingHistory[userId] = timestamps;
  }
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      if (Object.keys(inMemoryBookingHistory).length === 0) {
        storage.removeItem(BOOKING_RATE_STORAGE_KEY);
      } else {
        storage.setItem(BOOKING_RATE_STORAGE_KEY, JSON.stringify(inMemoryBookingHistory));
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function checkBookingRateLimit(
  userId: string,
  nowMs = Date.now()
): { allowed: boolean; retryAfterMs: number; reason?: string } {
  const safeUserId = userId.trim();
  if (!safeUserId) {
    return {
      allowed: false,
      retryAfterMs: BOOKING_COOLDOWN_MS,
      reason: 'Please sign in before submitting a booking.',
    };
  }

  const recent = readBookingHistory(safeUserId, nowMs).sort((a, b) => a - b);

  if (recent.length > 0) {
    const lastTs = recent[recent.length - 1];
    const elapsedSinceLast = nowMs - lastTs;
    if (elapsedSinceLast < BOOKING_COOLDOWN_MS) {
      const waitSec = Math.ceil((BOOKING_COOLDOWN_MS - elapsedSinceLast) / 1000);
      return {
        allowed: false,
        retryAfterMs: BOOKING_COOLDOWN_MS - elapsedSinceLast,
        reason: `Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before placing another booking.`,
      };
    }
  }

  if (recent.length >= MAX_BOOKINGS_PER_WINDOW) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(1000, oldest + BOOKING_RATE_WINDOW_MS - nowMs);
    const waitMins = Math.ceil(retryAfterMs / 60000);
    return {
      allowed: false,
      retryAfterMs,
      reason: `Booking limit reached (${MAX_BOOKINGS_PER_WINDOW} bookings per 15 minutes). Please try again in ${waitMins} minute${waitMins === 1 ? '' : 's'}.`,
    };
  }

  return { allowed: true, retryAfterMs: 0 };
}

export function recordBookingAttempt(userId: string, nowMs = Date.now()): void {
  const safeUserId = userId.trim();
  if (!safeUserId) return;
  const recent = readBookingHistory(safeUserId, nowMs);
  recent.push(nowMs);
  writeBookingHistory(safeUserId, recent.slice(-MAX_BOOKINGS_PER_WINDOW));
}

export function clearBookingRateLimit(userId?: string): void {
  if (!userId) {
    inMemoryBookingHistory = {};
    try {
      globalThis?.localStorage?.removeItem(BOOKING_RATE_STORAGE_KEY);
    } catch {
      // Ignore
    }
    return;
  }
  writeBookingHistory(userId.trim(), []);
}

export interface ServerBookingRateLimitState {
  lastBookingAtMs: number;
  windowStartAtMs: number;
  countInWindow: number;
}

export type ServerBookingRateLimitPlan =
  | {
      allowed: true;
      mode: 'create' | 'reset' | 'increment';
      nextCount: number;
    }
  | {
      allowed: false;
      retryAfterMs: number;
      reason: string;
    };

const SERVER_CLOCK_SKEW_BUFFER_MS = 15_000;

export function computeServerBookingRateLimitPlan(
  existing: ServerBookingRateLimitState | null | undefined,
  nowMs = Date.now()
): ServerBookingRateLimitPlan {
  if (!existing || !Number.isFinite(existing.lastBookingAtMs) || !Number.isFinite(existing.windowStartAtMs)) {
    return { allowed: true, mode: 'create', nextCount: 1 };
  }

  const elapsedSinceLast = nowMs - existing.lastBookingAtMs;
  if (elapsedSinceLast > -60_000 && elapsedSinceLast < BOOKING_COOLDOWN_MS) {
    const retryAfterMs = BOOKING_COOLDOWN_MS - Math.max(0, elapsedSinceLast);
    const waitSec = Math.ceil(retryAfterMs / 1000);
    return {
      allowed: false,
      retryAfterMs,
      reason: `Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before placing another booking.`,
    };
  }

  const count = Number.isFinite(existing.countInWindow) ? Math.floor(existing.countInWindow) : 1;
  const elapsedWindow = nowMs - existing.windowStartAtMs;

  // Reset only once safely past 15m + small clock-skew buffer so server request.time agrees
  if (elapsedWindow >= BOOKING_RATE_WINDOW_MS + SERVER_CLOCK_SKEW_BUFFER_MS) {
    return { allowed: true, mode: 'reset', nextCount: 1 };
  }

  if (count >= MAX_BOOKINGS_PER_WINDOW) {
    const retryAfterMs = Math.max(
      1000,
      existing.windowStartAtMs + BOOKING_RATE_WINDOW_MS + SERVER_CLOCK_SKEW_BUFFER_MS - nowMs
    );
    const waitMins = Math.ceil(retryAfterMs / 60000);
    return {
      allowed: false,
      retryAfterMs,
      reason: `Booking limit reached (${MAX_BOOKINGS_PER_WINDOW} bookings per 15 minutes). Please try again in ${waitMins} minute${waitMins === 1 ? '' : 's'}.`,
    };
  }

  return { allowed: true, mode: 'increment', nextCount: Math.max(2, count + 1) };
}

export const DUPLICATE_BOOKING_WINDOW_MS = 15_000;

interface RecentBookingFingerprintEntry {
  bookingId: string;
  recordedAtMs: number;
}

const recentBookingFingerprints = new Map<string, RecentBookingFingerprintEntry>();

export function generateBookingAttemptId(nowMs = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `bk_${Math.max(1, Math.floor(nowMs))}_${rand}`;
}

export function buildBookingSubmissionFingerprint(
  userId: string,
  phoneId: string,
  input: {
    mobileNumber: string;
    bookingDate: string;
    bookingTime: string;
    selectedColor?: string;
  }
): string {
  const uid = userId.trim();
  const pid = phoneId.trim().toLowerCase();
  const mobile = input.mobileNumber.replace(/\D/g, '');
  const date = input.bookingDate.trim();
  const time = input.bookingTime.trim().toLowerCase();
  const color = (input.selectedColor || '').trim().toLowerCase();
  return color
    ? `${uid}|${pid}|${mobile}|${date}|${time}|${color}`
    : `${uid}|${pid}|${mobile}|${date}|${time}`;
}

export function checkDuplicateBookingFingerprint(
  fingerprint: string,
  nowMs = Date.now()
): { isDuplicate: boolean; bookingId?: string; retryAfterMs: number } {
  const entry = recentBookingFingerprints.get(fingerprint);
  if (!entry) {
    return { isDuplicate: false, retryAfterMs: 0 };
  }
  const elapsed = nowMs - entry.recordedAtMs;
  if (elapsed >= 0 && elapsed < DUPLICATE_BOOKING_WINDOW_MS) {
    return {
      isDuplicate: true,
      bookingId: entry.bookingId,
      retryAfterMs: DUPLICATE_BOOKING_WINDOW_MS - elapsed,
    };
  }
  recentBookingFingerprints.delete(fingerprint);
  return { isDuplicate: false, retryAfterMs: 0 };
}

export function recordBookingFingerprint(
  fingerprint: string,
  bookingId: string,
  nowMs = Date.now()
): void {
  if (!fingerprint || !bookingId) return;
  recentBookingFingerprints.set(fingerprint, { bookingId, recordedAtMs: nowMs });
  // Prune expired entries so the map never grows unbounded
  if (recentBookingFingerprints.size > 32) {
    for (const [key, val] of recentBookingFingerprints.entries()) {
      if (nowMs - val.recordedAtMs >= DUPLICATE_BOOKING_WINDOW_MS) {
        recentBookingFingerprints.delete(key);
      }
    }
  }
}

export function clearBookingFingerprintsForTesting(): void {
  recentBookingFingerprints.clear();
}

export const ACTIVE_DEVICE_LOGIN_STORAGE_KEY = 'gms_device_active_gmail_v1';
export const BOUND_DEVICE_GMAIL_STORAGE_KEY = 'gms_device_bound_gmail_v1';

export interface DeviceActiveLoginLock {
  email: string;
  uid: string;
  lockedAtMs: number;
}

let inMemoryActiveDeviceLogin: DeviceActiveLoginLock | null = null;
let inMemoryBoundDeviceLogin: DeviceActiveLoginLock | null = null;

function parseLockRecord(raw: string | null): DeviceActiveLoginLock | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DeviceActiveLoginLock>;
    const email = typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : '';
    const uid = typeof parsed.uid === 'string' ? parsed.uid.trim() : '';
    const lockedAtMs =
      typeof parsed.lockedAtMs === 'number' && Number.isFinite(parsed.lockedAtMs)
        ? parsed.lockedAtMs
        : Date.now();
    if (email && uid) {
      return { email, uid, lockedAtMs };
    }
  } catch {
    // Ignore malformed JSON
  }
  return null;
}

function clearStoredLockKey(storageKey: string): void {
  try {
    globalThis?.localStorage?.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

function readActiveDeviceLoginStorage(): DeviceActiveLoginLock | null {
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const parsed = parseLockRecord(storage.getItem(ACTIVE_DEVICE_LOGIN_STORAGE_KEY));
      if (parsed) {
        if (isStoreAdminEmail(parsed.email)) {
          clearStoredLockKey(ACTIVE_DEVICE_LOGIN_STORAGE_KEY);
          inMemoryActiveDeviceLogin = null;
          return null;
        }
        inMemoryActiveDeviceLogin = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback to in-memory lock when storage is unavailable
  }
  if (inMemoryActiveDeviceLogin && isStoreAdminEmail(inMemoryActiveDeviceLogin.email)) {
    inMemoryActiveDeviceLogin = null;
    return null;
  }
  return inMemoryActiveDeviceLogin ? { ...inMemoryActiveDeviceLogin } : null;
}

function writeBoundDeviceLogin(lock: DeviceActiveLoginLock): void {
  if (isStoreAdminEmail(lock.email)) {
    return;
  }
  inMemoryBoundDeviceLogin = lock;
  try {
    globalThis?.localStorage?.setItem(
      BOUND_DEVICE_GMAIL_STORAGE_KEY,
      JSON.stringify(lock)
    );
  } catch {
    // Ignore storage write errors
  }
}

export function getBoundDeviceLogin(): DeviceActiveLoginLock | null {
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const parsed = parseLockRecord(storage.getItem(BOUND_DEVICE_GMAIL_STORAGE_KEY));
      if (parsed) {
        if (isStoreAdminEmail(parsed.email)) {
          clearStoredLockKey(BOUND_DEVICE_GMAIL_STORAGE_KEY);
          inMemoryBoundDeviceLogin = null;
          return null;
        }
        inMemoryBoundDeviceLogin = parsed;
        return parsed;
      }
      // Migrate from active session lock if bound lock wasn't written yet
      const activeFallback = parseLockRecord(storage.getItem(ACTIVE_DEVICE_LOGIN_STORAGE_KEY));
      if (activeFallback && !isStoreAdminEmail(activeFallback.email)) {
        writeBoundDeviceLogin(activeFallback);
        return activeFallback;
      }
    }
  } catch {
    // Fallback to in-memory bound lock
  }
  if (inMemoryBoundDeviceLogin && isStoreAdminEmail(inMemoryBoundDeviceLogin.email)) {
    inMemoryBoundDeviceLogin = null;
    return null;
  }
  return inMemoryBoundDeviceLogin ? { ...inMemoryBoundDeviceLogin } : null;
}

export function getActiveDeviceLogin(
  currentAuthUser?: { uid?: string | null; email?: string | null } | null
): DeviceActiveLoginLock | null {
  const stored = readActiveDeviceLoginStorage();
  if (stored) {
    return stored;
  }
  const email = (currentAuthUser?.email || '').trim().toLowerCase();
  const uid = (currentAuthUser?.uid || '').trim();
  if (email && uid && !isStoreAdminEmail(email)) {
    return { email, uid, lockedAtMs: Date.now() };
  }
  return null;
}

export const PRIMARY_STORE_ADMIN_EMAIL = 'gurudevmobilestore@gmail.com';
export const SECONDARY_ADMIN_PERSONAL_EMAIL = 'rkgemar437@gmail.com';
export const DUAL_ADMIN_DEVICE_EMAILS = [
  PRIMARY_STORE_ADMIN_EMAIL,
  SECONDARY_ADMIN_PERSONAL_EMAIL,
] as const;

export function isStoreAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === PRIMARY_STORE_ADMIN_EMAIL;
}

export function isDualAdminDeviceEmail(email: string | null | undefined): boolean {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return false;
  return DUAL_ADMIN_DEVICE_EMAILS.includes(
    normalized as (typeof DUAL_ADMIN_DEVICE_EMAILS)[number]
  );
}

export function arePairedDualAdminEmails(
  emailA: string | null | undefined,
  emailB: string | null | undefined
): boolean {
  return isDualAdminDeviceEmail(emailA) && isDualAdminDeviceEmail(emailB);
}

function canSwitchPastBoundLock(
  boundEmail: string,
  candidateEmail: string
): boolean {
  if (!boundEmail || !candidateEmail) return true;
  if (boundEmail === candidateEmail) return true;
  // The Store Owner's designated Admin Gmail ("gurudevmobilestore@gmail.com")
  // is never restricted by any bound customer account on this device.
  if (isStoreAdminEmail(candidateEmail)) return true;
  if (arePairedDualAdminEmails(boundEmail, candidateEmail)) return true;
  return false;
}

export function recordActiveDeviceLogin(
  user: { uid?: string | null; email?: string | null } | null | undefined,
  nowMs = Date.now()
): DeviceActiveLoginLock | null {
  const email = (user?.email || '').trim().toLowerCase();
  const uid = (user?.uid || '').trim();
  if (!email || !uid) return null;

  // Never impose any active or bound device login lock on the Admin Gmail
  if (isStoreAdminEmail(email)) {
    clearActiveDeviceLogin();
    return null;
  }

  const existingBound = getBoundDeviceLogin();
  if (existingBound && !canSwitchPastBoundLock(existingBound.email, email)) {
    return null;
  }

  const lock: DeviceActiveLoginLock = {
    email,
    uid,
    lockedAtMs: nowMs,
  };
  inMemoryActiveDeviceLogin = lock;
  try {
    globalThis?.localStorage?.setItem(
      ACTIVE_DEVICE_LOGIN_STORAGE_KEY,
      JSON.stringify(lock)
    );
  } catch {
    // Ignore storage write errors in restricted browsers
  }

  if (!existingBound) {
    writeBoundDeviceLogin(lock);
  }

  return lock;
}

export function clearActiveDeviceLogin(): void {
  inMemoryActiveDeviceLogin = null;
  try {
    globalThis?.localStorage?.removeItem(ACTIVE_DEVICE_LOGIN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function clearBoundDeviceLoginForTesting(): void {
  clearActiveDeviceLogin();
  inMemoryBoundDeviceLogin = null;
  try {
    globalThis?.localStorage?.removeItem(BOUND_DEVICE_GMAIL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function clearDeviceLockAfterAccountDeletion(): void {
  clearBoundDeviceLoginForTesting();
}

export function canSignInOnThisDevice(
  currentAuthUser?: { uid?: string | null; email?: string | null } | null,
  candidateEmail?: string | null
): {
  allowed: boolean;
  activeLock: DeviceActiveLoginLock | null;
  boundLock: DeviceActiveLoginLock | null;
  reason?: 'active-session' | 'device-bound';
  message?: string;
} {
  const activeLock = getActiveDeviceLogin(currentAuthUser);
  const boundLock = getBoundDeviceLogin();
  const normalizedCandidate = (candidateEmail || '').trim().toLowerCase();

  // Admin Gmail ("gurudevmobilestore@gmail.com") has zero login restrictions
  if (isStoreAdminEmail(normalizedCandidate)) {
    return { allowed: true, activeLock: null, boundLock };
  }

  if (activeLock) {
    if (!normalizedCandidate || normalizedCandidate !== activeLock.email) {
      return {
        allowed: false,
        activeLock,
        boundLock,
        reason: 'active-session',
        message: CUSTOMER_ALREADY_LOGIN_MESSAGE,
      };
    }
  }

  if (
    boundLock &&
    normalizedCandidate &&
    !canSwitchPastBoundLock(boundLock.email, normalizedCandidate)
  ) {
    return {
      allowed: false,
      activeLock,
      boundLock,
      reason: 'device-bound',
      message: CUSTOMER_ALREADY_LOGIN_MESSAGE,
    };
  }

  return { allowed: true, activeLock, boundLock };
}

const VALID_RECAPTCHA_SITE_KEY_PATTERN = /^[A-Za-z0-9_-]{20,120}$/;
const PLACEHOLDER_KEY_PATTERN =
  /^(?:your|my|test|demo|sample|placeholder|changeme|replace|xxx)/i;

export function resolveAppCheckSiteKey(
  envSiteKey?: string | null,
  configSiteKey?: string | null
): string {
  const candidates = [envSiteKey, configSiteKey];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (PLACEHOLDER_KEY_PATTERN.test(trimmed)) continue;
    if (VALID_RECAPTCHA_SITE_KEY_PATTERN.test(trimmed)) {
      return trimmed;
    }
  }
  return '';
}

export function normalizeEmailToDeletedAccountId(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return '';
  return normalized
    .replace(/_/g, '_u')
    .replace(/@/g, '_a')
    .replace(/\./g, '_d')
    .replace(/\+/g, '_p')
    .replace(/[^a-z0-9_-]/g, '_x');
}

export function formatDeletedAccountMessage(email?: string | null): string {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail) {
    return `Account Permanently Deleted: The Gmail account (${cleanEmail}) was permanently deleted and can no longer be used to log in or register on this website. Please sign in with a different Gmail account.`;
  }
  return 'Account Permanently Deleted: This Gmail account was permanently deleted and can no longer be used to log in or register on this website. Please sign in with a different Gmail account.';
}

// -----------------------------------------------------------------------------
// Customer Single-Device Binding & Admin Maximum 4 Active Devices Rules
// -----------------------------------------------------------------------------
export const CUSTOMER_ALREADY_LOGIN_MESSAGE = 'Already Login';
export const ADMIN_MAX_ACTIVE_DEVICES = 4;
export const ADMIN_ALREADY_LOGIN_MESSAGE = 'Already Login – Maximum 4 Devices Allowed';
export const ADMIN_DEVICE_ID_STORAGE_KEY = 'gms_admin_device_id_v1';
export const CUSTOMER_DEVICE_ID_STORAGE_KEY = 'gms_customer_device_id_v1';
export const ADMIN_DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

let inMemoryAdminDeviceId: string | null = null;
let inMemoryCustomerDeviceId: string | null = null;

export function isValidAdminDeviceId(deviceId: unknown): deviceId is string {
  return (
    typeof deviceId === 'string' &&
    ADMIN_DEVICE_ID_PATTERN.test(deviceId.trim())
  );
}

export function generateAdminDeviceId(nowMs = Date.now()): string {
  const tsPart = Math.max(1, Math.floor(nowMs)).toString(36);
  let randomPart = '';
  try {
    const cryptoObj = globalThis?.crypto;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      cryptoObj.getRandomValues(bytes);
      randomPart = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  if (!randomPart) {
    randomPart = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `dev_${tsPart}_${randomPart}`.slice(0, 48);
}

export function getStoredAdminDeviceId(): string | null {
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const raw = storage.getItem(ADMIN_DEVICE_ID_STORAGE_KEY);
      if (isValidAdminDeviceId(raw)) {
        const clean = raw.trim();
        inMemoryAdminDeviceId = clean;
        return clean;
      }
    }
  } catch {
    // Fallback to in-memory device ID
  }
  return isValidAdminDeviceId(inMemoryAdminDeviceId) ? inMemoryAdminDeviceId : null;
}

export function getOrCreateAdminDeviceId(): string {
  const existing = getStoredAdminDeviceId();
  if (existing) {
    return existing;
  }
  const created = generateAdminDeviceId();
  inMemoryAdminDeviceId = created;
  try {
    globalThis?.localStorage?.setItem(ADMIN_DEVICE_ID_STORAGE_KEY, created);
  } catch {
    // Ignore storage write errors in private/restricted browsers
  }
  return created;
}

export function setAdminDeviceIdForTesting(deviceId: string | null): void {
  if (!deviceId) {
    inMemoryAdminDeviceId = null;
    try {
      globalThis?.localStorage?.removeItem(ADMIN_DEVICE_ID_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    return;
  }
  inMemoryAdminDeviceId = deviceId.trim();
  try {
    globalThis?.localStorage?.setItem(ADMIN_DEVICE_ID_STORAGE_KEY, inMemoryAdminDeviceId);
  } catch {
    // Ignore storage errors
  }
}

export function normalizeAdminActiveDeviceIds(
  raw: unknown,
  maxDevices = ADMIN_MAX_ACTIVE_DEVICES
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of raw) {
    if (!isValidAdminDeviceId(item)) continue;
    const clean = item.trim();
    if (seen.has(clean)) continue;
    seen.add(clean);
    normalized.push(clean);
    if (normalized.length >= maxDevices) break;
  }
  return normalized;
}

export type AdminDeviceLoginDecision =
  | {
      allowed: true;
      alreadyActive: boolean;
      activeCount: number;
      nextActiveDeviceIds: string[];
    }
  | {
      allowed: false;
      alreadyActive: false;
      activeCount: number;
      nextActiveDeviceIds: string[];
      message: typeof ADMIN_ALREADY_LOGIN_MESSAGE;
    };

export function evaluateAdminDeviceLogin(
  existingDeviceIds: unknown,
  deviceId: string,
  maxDevices = ADMIN_MAX_ACTIVE_DEVICES
): AdminDeviceLoginDecision {
  const current = normalizeAdminActiveDeviceIds(existingDeviceIds, maxDevices);
  const cleanDeviceId = deviceId.trim();

  if (!isValidAdminDeviceId(cleanDeviceId)) {
    return {
      allowed: false,
      alreadyActive: false,
      activeCount: current.length,
      nextActiveDeviceIds: current,
      message: ADMIN_ALREADY_LOGIN_MESSAGE,
    };
  }

  // Same device refreshing / logging in again stays in its existing slot (zero eviction)
  if (current.includes(cleanDeviceId)) {
    return {
      allowed: true,
      alreadyActive: true,
      activeCount: current.length,
      nextActiveDeviceIds: current,
    };
  }

  // 5th device (or beyond maxDevices) is strictly blocked without affecting the 4 active devices
  if (current.length >= maxDevices) {
    return {
      allowed: false,
      alreadyActive: false,
      activeCount: current.length,
      nextActiveDeviceIds: current,
      message: ADMIN_ALREADY_LOGIN_MESSAGE,
    };
  }

  const nextActiveDeviceIds = [...current, cleanDeviceId];
  return {
    allowed: true,
    alreadyActive: false,
    activeCount: nextActiveDeviceIds.length,
    nextActiveDeviceIds,
  };
}

export function evaluateAdminDeviceLogout(
  existingDeviceIds: unknown,
  deviceId: string,
  maxDevices = ADMIN_MAX_ACTIVE_DEVICES
): {
  changed: boolean;
  activeCount: number;
  nextActiveDeviceIds: string[];
} {
  const current = normalizeAdminActiveDeviceIds(existingDeviceIds, maxDevices);
  const cleanDeviceId = deviceId.trim();
  const nextActiveDeviceIds = current.filter((id) => id !== cleanDeviceId);
  return {
    changed: nextActiveDeviceIds.length !== current.length,
    activeCount: nextActiveDeviceIds.length,
    nextActiveDeviceIds,
  };
}

export function generateCustomerDeviceId(nowMs = Date.now()): string {
  const tsPart = Math.max(1, Math.floor(nowMs)).toString(36);
  let randomPart = '';
  try {
    const cryptoObj = globalThis?.crypto;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      cryptoObj.getRandomValues(bytes);
      randomPart = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  if (!randomPart) {
    randomPart = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `cdev_${tsPart}_${randomPart}`.slice(0, 48);
}

export function getStoredCustomerDeviceId(): string | null {
  try {
    const storage = globalThis?.localStorage;
    if (storage) {
      const raw = storage.getItem(CUSTOMER_DEVICE_ID_STORAGE_KEY);
      if (isValidAdminDeviceId(raw)) {
        const clean = raw.trim();
        inMemoryCustomerDeviceId = clean;
        return clean;
      }
    }
  } catch {
    // Fallback to in-memory device ID
  }
  return isValidAdminDeviceId(inMemoryCustomerDeviceId) ? inMemoryCustomerDeviceId : null;
}

export function getOrCreateCustomerDeviceId(): string {
  const existing = getStoredCustomerDeviceId();
  if (existing) {
    return existing;
  }
  const created = generateCustomerDeviceId();
  inMemoryCustomerDeviceId = created;
  try {
    globalThis?.localStorage?.setItem(CUSTOMER_DEVICE_ID_STORAGE_KEY, created);
  } catch {
    // Ignore storage write errors in restricted browsers
  }
  return created;
}

export function setCustomerDeviceIdForTesting(deviceId: string | null): void {
  if (!deviceId) {
    inMemoryCustomerDeviceId = null;
    try {
      globalThis?.localStorage?.removeItem(CUSTOMER_DEVICE_ID_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    return;
  }
  inMemoryCustomerDeviceId = deviceId.trim();
  try {
    globalThis?.localStorage?.setItem(CUSTOMER_DEVICE_ID_STORAGE_KEY, inMemoryCustomerDeviceId);
  } catch {
    // Ignore storage errors
  }
}

export type CustomerDeviceBindingDecision =
  | {
      allowed: true;
      mode: 'admin-bypass';
    }
  | {
      allowed: true;
      mode: 'create' | 'reuse';
      boundEmail: string;
    }
  | {
      allowed: false;
      boundEmail: string;
      message: typeof CUSTOMER_ALREADY_LOGIN_MESSAGE;
    };

export function evaluateCustomerDeviceBinding(
  existingBoundEmail: string | null | undefined,
  candidateEmail: string | null | undefined
): CustomerDeviceBindingDecision {
  const normalizedCandidate = (candidateEmail || '').trim().toLowerCase();
  if (!normalizedCandidate) {
    return {
      allowed: false,
      boundEmail: (existingBoundEmail || '').trim().toLowerCase(),
      message: CUSTOMER_ALREADY_LOGIN_MESSAGE,
    };
  }

  // Admin Gmail uses its separate 4-device session rule and is never restricted by customer binding
  if (isStoreAdminEmail(normalizedCandidate)) {
    return { allowed: true, mode: 'admin-bypass' };
  }

  const normalizedExisting = (existingBoundEmail || '').trim().toLowerCase();
  if (!normalizedExisting) {
    return {
      allowed: true,
      mode: 'create',
      boundEmail: normalizedCandidate,
    };
  }

  if (normalizedExisting === normalizedCandidate) {
    return {
      allowed: true,
      mode: 'reuse',
      boundEmail: normalizedExisting,
    };
  }

  return {
    allowed: false,
    boundEmail: normalizedExisting,
    message: CUSTOMER_ALREADY_LOGIN_MESSAGE,
  };
}



