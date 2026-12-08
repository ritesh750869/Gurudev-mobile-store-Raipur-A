import type {
  ArchivedBookingSnapshot,
  BannerFormInput,
  Booking,
  BookingFormInput,
  BookingStatus,
  DeletedUserArchive,
  Phone,
  PhoneFormInput,
  UserBlockFormInput,
  UserBlockRecord,
  UserProfile,
} from '../types/store';
import { isValidSafeImageUrl } from './security';

export const BLUEPRINT_LIMITS = {
  id: { minLength: 1, maxLength: 128, pattern: /^[a-zA-Z0-9_-]+$/ },
  fullName: { minLength: 1, maxLength: 100 },
  email: { minLength: 3, maxLength: 150 },
  phoneNumber: { minLength: 0, maxLength: 20 },
  blockReason: { minLength: 3, maxLength: 300 },
  phoneName: { minLength: 2, maxLength: 100 },
  brand: { minLength: 2, maxLength: 50 },
  price: { min: 1000, max: 10000000 },
  imageUrl: { minLength: 5, maxLength: 300000 },
  customerName: { minLength: 2, maxLength: 80 },
  mobileNumber: { minLength: 7, maxLength: 18, pattern: /^[0-9+\-\s]{7,18}$/ },
  bookingDate: { minLength: 10, maxLength: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  bookingTime: { minLength: 3, maxLength: 20 },
  banner: {
    title: { minLength: 2, maxLength: 100 },
    subtitle: { minLength: 2, maxLength: 120 },
    description: { maxLength: 240 },
    ctaLabel: { minLength: 2, maxLength: 30 },
    brandTag: { maxLength: 40 },
    targetBrand: { maxLength: 40 },
    sortOrder: { min: 0, max: 999 },
  },
  phoneBrand: {
    name: { minLength: 2, maxLength: 50 },
    mark: { minLength: 1, maxLength: 24 },
    accentColor: { minLength: 4, maxLength: 20, pattern: /^#[0-9a-fA-F]{3,8}$/ },
    colors: { minLength: 1, maxLength: 160 },
    sortOrder: { min: 0, max: 999 },
  },
  specs: {
    display: 120,
    processor: 120,
    ramStorage: 120,
    camera: 160,
    frontCamera: 120,
    battery: 120,
    network: 120,
    os: 80,
    color: 80,
    fingerprintSensor: 120,
    waterDustResistance: 120,
    otherFeatures: 200,
  },
} as const;

export const BOOKING_TIME_SLOTS = [
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '01:00 PM',
  '02:00 PM',
  '03:00 PM',
  '04:00 PM',
  '05:00 PM',
  '06:00 PM',
  '07:00 PM',
  '08:00 PM',
  '09:00 PM',
  '10:00 PM',
] as const;

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatDisplayDate(isoDate: string): string {
  if (!BLUEPRINT_LIMITS.bookingDate.pattern.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-');
  return `${day}-${month}-${year}`;
}

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatReadableBookingDate(isoDate: string): string {
  if (!BLUEPRINT_LIMITS.bookingDate.pattern.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-');
  const monthIdx = Number(month) - 1;
  const monthLabel = SHORT_MONTH_NAMES[monthIdx];
  if (!monthLabel) return isoDate;
  return `${Number(day)} ${monthLabel} ${year}`;
}

export function slugifyPhoneId(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || `phone-${Date.now()}`;
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function getTodayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateBookingInput(
  input: BookingFormInput,
  todayIso = getTodayIsoDate()
): { valid: boolean; errors: Partial<Record<keyof BookingFormInput, string>> } {
  const errors: Partial<Record<keyof BookingFormInput, string>> = {};

  const name = input.customerName.trim();
  if (!name) {
    errors.customerName = 'Full name is required.';
  } else if (name.length < BLUEPRINT_LIMITS.customerName.minLength) {
    errors.customerName = 'Name must be at least 2 characters.';
  } else if (name.length > BLUEPRINT_LIMITS.customerName.maxLength) {
    errors.customerName = `Name cannot exceed ${BLUEPRINT_LIMITS.customerName.maxLength} characters.`;
  }

  const mobile = input.mobileNumber.trim();
  const digitsOnly = mobile.replace(/[^0-9]/g, '');
  if (!mobile) {
    errors.mobileNumber = 'Mobile number is required.';
  } else if (
    !BLUEPRINT_LIMITS.mobileNumber.pattern.test(mobile) ||
    digitsOnly.length < 10
  ) {
    errors.mobileNumber = 'Enter a valid 10-digit mobile number.';
  }

  const date = input.bookingDate.trim();
  if (!date) {
    errors.bookingDate = 'Booking date is required.';
  } else if (!BLUEPRINT_LIMITS.bookingDate.pattern.test(date)) {
    errors.bookingDate = 'Select a valid date (YYYY-MM-DD).';
  } else if (date < todayIso) {
    errors.bookingDate = 'Booking date cannot be in the past.';
  }

  const time = input.bookingTime.trim();
  if (!time) {
    errors.bookingTime = 'Booking time is required.';
  } else if (
    time.length < BLUEPRINT_LIMITS.bookingTime.minLength ||
    time.length > BLUEPRINT_LIMITS.bookingTime.maxLength
  ) {
    errors.bookingTime = 'Select a valid booking time slot.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePhoneInput(
  input: PhoneFormInput
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const name = input.name.trim();
  if (name.length < BLUEPRINT_LIMITS.phoneName.minLength || name.length > BLUEPRINT_LIMITS.phoneName.maxLength) {
    errors.name = `Phone name must be between ${BLUEPRINT_LIMITS.phoneName.minLength} and ${BLUEPRINT_LIMITS.phoneName.maxLength} characters.`;
  }

  const brand = input.brand.trim();
  if (brand.length < BLUEPRINT_LIMITS.brand.minLength || brand.length > BLUEPRINT_LIMITS.brand.maxLength) {
    errors.brand = `Brand must be between ${BLUEPRINT_LIMITS.brand.minLength} and ${BLUEPRINT_LIMITS.brand.maxLength} characters.`;
  }

  const parsedPrice = Number(input.price);
  if (!Number.isFinite(parsedPrice) || parsedPrice < BLUEPRINT_LIMITS.price.min || parsedPrice > BLUEPRINT_LIMITS.price.max) {
    errors.price = `Price must be between ₹${BLUEPRINT_LIMITS.price.min.toLocaleString('en-IN')} and ₹${BLUEPRINT_LIMITS.price.max.toLocaleString('en-IN')}.`;
  }

  const imageUrl = input.imageUrl.trim();
  if (
    imageUrl.length < BLUEPRINT_LIMITS.imageUrl.minLength ||
    imageUrl.length > BLUEPRINT_LIMITS.imageUrl.maxLength ||
    !isValidSafeImageUrl(imageUrl)
  ) {
    errors.imageUrl =
      'Provide a valid HTTPS photo URL, store preset, or JPEG/PNG/WebP upload.';
  }

  const specKeys: Array<[keyof PhoneFormInput['specs'], string, number]> = [
    ['display', 'Display spec', BLUEPRINT_LIMITS.specs.display],
    ['processor', 'Processor spec', BLUEPRINT_LIMITS.specs.processor],
    ['ramStorage', 'RAM & Storage spec', BLUEPRINT_LIMITS.specs.ramStorage],
    ['camera', 'Camera spec', BLUEPRINT_LIMITS.specs.camera],
    ['battery', 'Battery spec', BLUEPRINT_LIMITS.specs.battery],
    ['os', 'OS spec', BLUEPRINT_LIMITS.specs.os],
    ['color', 'Color finish', BLUEPRINT_LIMITS.specs.color],
  ];

  for (const [key, label, maxLen] of specKeys) {
    const val = (input.specs[key] || '').trim();
    if (!val) {
      errors[`specs.${key}`] = `${label} is required.`;
    } else if (val.length > maxLen) {
      errors[`specs.${key}`] = `${label} cannot exceed ${maxLen} characters.`;
    }
  }

  const optionalSpecKeys: Array<[keyof PhoneFormInput['specs'], string, number]> = [
    ['frontCamera', 'Front Camera spec', BLUEPRINT_LIMITS.specs.frontCamera],
    ['network', '5G / Network Support spec', BLUEPRINT_LIMITS.specs.network],
    ['fingerprintSensor', 'Fingerprint Sensor spec', BLUEPRINT_LIMITS.specs.fingerprintSensor],
    ['waterDustResistance', 'Water & Dust Resistance spec', BLUEPRINT_LIMITS.specs.waterDustResistance],
    ['otherFeatures', 'Other Features spec', BLUEPRINT_LIMITS.specs.otherFeatures],
  ];

  for (const [key, label, maxLen] of optionalSpecKeys) {
    const val = (input.specs[key] || '').trim();
    if (val.length > maxLen) {
      errors[`specs.${key}`] = `${label} cannot exceed ${maxLen} characters.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function normalizeBookingStatus(status: unknown): BookingStatus {
  if (typeof status !== 'string') return 'Pending';
  const cleaned = status.trim();
  if (cleaned === 'Accepted' || cleaned === 'Confirm Booking') {
    return 'Confirm Booking';
  }
  if (cleaned === 'Out of Stock') return 'Out of Stock';
  if (cleaned === 'Rejected') return 'Rejected';
  if (cleaned === 'Cancelled') return 'Cancelled';
  return 'Pending';
}

export function canUserCancelBooking(status: BookingStatus): boolean {
  const normalized = normalizeBookingStatus(status);
  return normalized === 'Pending' || normalized === 'Confirm Booking';
}

export function normalizeBrandKey(brand: string): string {
  const cleaned = (brand || '').trim().toLowerCase();
  if (cleaned === 'iphone') return 'apple';
  return cleaned;
}

export function matchesPhoneBrand(phoneBrand: string, selectedBrand: string): boolean {
  const selected = (selectedBrand || '').trim();
  if (!selected || selected.toLowerCase() === 'all') return true;
  return normalizeBrandKey(phoneBrand) === normalizeBrandKey(selected);
}

export function dedupeBrandNames(brands: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of brands) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const key = normalizeBrandKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

export function sortStorefrontPhones(phones: Phone[]): Phone[] {
  return [...phones].sort((a, b) => {
    const nameDiff = (a.name || '')
      .trim()
      .localeCompare((b.name || '').trim(), 'en', {
        sensitivity: 'base',
        numeric: true,
      });
    if (nameDiff !== 0) return nameDiff;
    const brandDiff = (a.brand || '')
      .trim()
      .localeCompare((b.brand || '').trim(), 'en', { sensitivity: 'base' });
    if (brandDiff !== 0) return brandDiff;
    return (a.id || '').localeCompare(b.id || '', 'en', { sensitivity: 'base' });
  });
}

export function filterPhones(
  phones: Phone[],
  options: {
    searchQuery?: string;
    brand?: string;
    availability?: 'All' | 'Available' | 'Out of Stock';
    onlyPublished?: boolean;
  }
): Phone[] {
  const query = (options.searchQuery || '').trim().toLowerCase();
  const brand = (options.brand || 'All').trim();
  const availability = options.availability || 'All';
  const onlyPublished = options.onlyPublished ?? true;

  return phones.filter((phone) => {
    if (onlyPublished && !phone.published) return false;
    if (!matchesPhoneBrand(phone.brand, brand)) return false;
    if (availability !== 'All' && phone.status !== availability) return false;
    if (query) {
      const haystack = [
        phone.name,
        phone.brand,
        phone.specs.processor,
        phone.specs.ramStorage,
        phone.specs.camera,
        phone.specs.display,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterCustomerUsers(
  users: UserProfile[],
  adminEmail = 'gurudevmobilestore@gmail.com',
  legacyAdminEmail = 'rkgemar437@gmail.com'
): UserProfile[] {
  const excludedEmails = new Set(
    [adminEmail, legacyAdminEmail]
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
  return users.filter((user) => {
    if (user.role === 'admin') return false;
    const emailLower = user.email.trim().toLowerCase();
    if (emailLower && excludedEmails.has(emailLower)) return false;
    return true;
  });
}

export function isBookingBeforeCutoff(
  createdAtMs: number | undefined,
  cutoffMs: number | null | undefined
): boolean {
  if (cutoffMs === null || cutoffMs === undefined || !Number.isFinite(cutoffMs)) {
    return false;
  }
  if (createdAtMs === undefined || !Number.isFinite(createdAtMs)) {
    return true;
  }
  return createdAtMs < cutoffMs;
}

export function filterBookingsByCutoff(
  bookings: Booking[],
  cutoffMs: number | null | undefined
): Booking[] {
  if (cutoffMs === null || cutoffMs === undefined || !Number.isFinite(cutoffMs)) {
    return bookings;
  }
  return bookings.filter((booking) => !isBookingBeforeCutoff(booking.createdAtMs, cutoffMs));
}

export function filterVisibleBookingsForAdmin(
  bookings: Booking[],
  excludedUserIds: Iterable<string> = []
): Booking[] {
  const excludedSet = new Set<string>();
  for (const uid of excludedUserIds) {
    const cleaned = uid.trim();
    if (cleaned) excludedSet.add(cleaned);
  }
  if (excludedSet.size === 0) return bookings;
  return bookings.filter((booking) => !excludedSet.has(booking.userId.trim()));
}

export function computeAdminMetrics(
  phones: Phone[],
  bookings: Booking[],
  users: UserProfile[],
  options?: {
    adminEmail?: string;
    legacyAdminEmail?: string;
    excludedBookingUserIds?: Iterable<string>;
  }
): {
  totalPhones: number;
  availablePhones: number;
  publishedPhones: number;
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  outOfStockBookings: number;
  rejectedBookings: number;
  cancelledBookings: number;
  totalUsers: number;
} {
  const customerUsers = filterCustomerUsers(
    users,
    options?.adminEmail,
    options?.legacyAdminEmail
  );
  const visibleBookings = filterVisibleBookingsForAdmin(
    bookings,
    options?.excludedBookingUserIds
  );
  return {
    totalPhones: phones.length,
    availablePhones: phones.filter((p) => p.status === 'Available').length,
    publishedPhones: phones.filter((p) => p.published).length,
    totalBookings: visibleBookings.length,
    pendingBookings: visibleBookings.filter((b) => normalizeBookingStatus(b.status) === 'Pending').length,
    confirmedBookings: visibleBookings.filter((b) => normalizeBookingStatus(b.status) === 'Confirm Booking').length,
    outOfStockBookings: visibleBookings.filter((b) => normalizeBookingStatus(b.status) === 'Out of Stock').length,
    rejectedBookings: visibleBookings.filter((b) => normalizeBookingStatus(b.status) === 'Rejected').length,
    cancelledBookings: visibleBookings.filter((b) => normalizeBookingStatus(b.status) === 'Cancelled').length,
    totalUsers: customerUsers.length,
  };
}

export function validateBannerInput(
  input: BannerFormInput
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const title = input.title.trim();
  if (
    title.length < BLUEPRINT_LIMITS.banner.title.minLength ||
    title.length > BLUEPRINT_LIMITS.banner.title.maxLength
  ) {
    errors.title = `Banner title must be between ${BLUEPRINT_LIMITS.banner.title.minLength} and ${BLUEPRINT_LIMITS.banner.title.maxLength} characters.`;
  }

  const subtitle = input.subtitle.trim();
  if (
    subtitle.length < BLUEPRINT_LIMITS.banner.subtitle.minLength ||
    subtitle.length > BLUEPRINT_LIMITS.banner.subtitle.maxLength
  ) {
    errors.subtitle = `Subtitle must be between ${BLUEPRINT_LIMITS.banner.subtitle.minLength} and ${BLUEPRINT_LIMITS.banner.subtitle.maxLength} characters.`;
  }

  if (input.description.trim().length > BLUEPRINT_LIMITS.banner.description.maxLength) {
    errors.description = `Description cannot exceed ${BLUEPRINT_LIMITS.banner.description.maxLength} characters.`;
  }

  const cta = input.ctaLabel.trim();
  if (
    cta.length < BLUEPRINT_LIMITS.banner.ctaLabel.minLength ||
    cta.length > BLUEPRINT_LIMITS.banner.ctaLabel.maxLength
  ) {
    errors.ctaLabel = `Button text must be between ${BLUEPRINT_LIMITS.banner.ctaLabel.minLength} and ${BLUEPRINT_LIMITS.banner.ctaLabel.maxLength} characters.`;
  }

  const img = input.imageUrl.trim();
  if (
    img.length < BLUEPRINT_LIMITS.imageUrl.minLength ||
    img.length > BLUEPRINT_LIMITS.imageUrl.maxLength ||
    !isValidSafeImageUrl(img)
  ) {
    errors.imageUrl =
      'Provide a valid HTTPS banner URL, store preset, or JPEG/PNG/WebP upload.';
  }

  const sortNum = Number(input.sortOrder);
  if (
    !Number.isFinite(sortNum) ||
    sortNum < BLUEPRINT_LIMITS.banner.sortOrder.min ||
    sortNum > BLUEPRINT_LIMITS.banner.sortOrder.max
  ) {
    errors.sortOrder = `Order must be between ${BLUEPRINT_LIMITS.banner.sortOrder.min} and ${BLUEPRINT_LIMITS.banner.sortOrder.max}.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function isOwnerEmail(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
  adminEmail: string
): boolean {
  return Boolean(
    email &&
      email.trim().toLowerCase() === adminEmail.trim().toLowerCase() &&
      emailVerified === true
  );
}

export const ADMIN_DISPLAY_NAME = 'Gurudev';

export function buildFallbackUserProfile(
  authUser: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
    emailVerified?: boolean | null;
  },
  adminEmail: string
): UserProfile {
  const safeEmail = sanitizeText(
    authUser.email || `${authUser.uid}@gurudevmobile.local`,
    BLUEPRINT_LIMITS.email.maxLength
  );
  const owner = isOwnerEmail(authUser.email, authUser.emailVerified, adminEmail);
  const defaultName = owner
    ? ADMIN_DISPLAY_NAME
    : sanitizeText(
        authUser.displayName || safeEmail.split('@')[0] || 'Customer',
        BLUEPRINT_LIMITS.fullName.maxLength
      );
  return {
    uid: authUser.uid,
    fullName: defaultName,
    email: safeEmail,
    phoneNumber: '',
    role: owner ? 'admin' : 'customer',
  };
}

export function resolveHeaderDisplayName(
  userProfile: UserProfile | null,
  isAdmin: boolean
): string {
  if (isAdmin) return ADMIN_DISPLAY_NAME;
  return userProfile?.fullName || '';
}

export function parseColorList(colorText: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawPart of colorText.split(',')) {
    const cleaned = rawPart.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function formatColorList(colors: string[]): string {
  return parseColorList(colors.join(',')).join(', ');
}

export function inferBrandFromPhoneName(phoneName: string): string {
  const lower = phoneName.trim().toLowerCase();
  if (!lower) return '';
  if (lower.includes('iphone') || lower.includes('apple')) return 'Apple';
  if (lower.includes('samsung') || lower.includes('galaxy')) return 'Samsung';
  if (lower.includes('pixel') || lower.includes('google')) return 'Google';
  if (lower.includes('oneplus')) return 'OnePlus';
  if (lower.includes('iqoo')) return 'iQOO';
  if (lower.includes('redmi')) return 'Redmi';
  if (lower.includes('poco')) return 'POCO';
  if (lower.includes('xiaomi')) return 'Xiaomi';
  if (lower.includes('realme')) return 'realme';
  if (lower.includes('vivo')) return 'vivo';
  if (lower.includes('oppo')) return 'Oppo';
  if (lower.includes('motorola') || lower.startsWith('moto ')) return 'Motorola';
  if (lower.includes('nothing') || lower.startsWith('cmf ')) return 'Nothing';
  if (lower.includes('tecno')) return 'TECNO';
  if (lower.includes('infinix')) return 'Infinix';
  if (lower.includes('lava')) return 'LAVA';
  if (lower.includes('itel')) return 'itel';
  if (lower.includes('asus') || lower.includes('rog ')) return 'ASUS';
  return '';
}

export function validatePhoneNameEntry(input: {
  name: string;
  brand: string;
  colorText: string;
  price?: string;
  isNew?: boolean;
}): { valid: boolean; errors: Record<string, string>; normalizedColor: string } {
  const errors: Record<string, string> = {};

  const name = input.name.trim();
  if (
    name.length < BLUEPRINT_LIMITS.phoneName.minLength ||
    name.length > BLUEPRINT_LIMITS.phoneName.maxLength
  ) {
    errors.name = `Phone name must be between ${BLUEPRINT_LIMITS.phoneName.minLength} and ${BLUEPRINT_LIMITS.phoneName.maxLength} characters.`;
  }

  const brand = input.brand.trim();
  if (
    brand.length < BLUEPRINT_LIMITS.brand.minLength ||
    brand.length > BLUEPRINT_LIMITS.brand.maxLength
  ) {
    errors.brand = `Brand must be between ${BLUEPRINT_LIMITS.brand.minLength} and ${BLUEPRINT_LIMITS.brand.maxLength} characters.`;
  }

  const colors = parseColorList(input.colorText);
  const normalizedColor = colors.join(', ');
  if (colors.length === 0) {
    errors.colors = 'Add at least one color (e.g. Black Titanium, Silver).';
  } else if (normalizedColor.length > BLUEPRINT_LIMITS.specs.color) {
    errors.colors = `Combined colors cannot exceed ${BLUEPRINT_LIMITS.specs.color} characters.`;
  }

  if (input.isNew && input.price !== undefined) {
    const parsedPrice = Number(input.price);
    if (
      !Number.isFinite(parsedPrice) ||
      parsedPrice < BLUEPRINT_LIMITS.price.min ||
      parsedPrice > BLUEPRINT_LIMITS.price.max
    ) {
      errors.price = `Price must be between ₹${BLUEPRINT_LIMITS.price.min.toLocaleString('en-IN')} and ₹${BLUEPRINT_LIMITS.price.max.toLocaleString('en-IN')}.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedColor,
  };
}

export function countPhonesByBrand(
  phones: Phone[],
  brandFilterKeys: string[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of brandFilterKeys) {
    counts[key] = 0;
  }
  for (const phone of phones) {
    const brandLower = phone.brand.trim().toLowerCase();
    const matchedKey = brandFilterKeys.find((k) => k.toLowerCase() === brandLower);
    if (matchedKey) {
      counts[matchedKey] = (counts[matchedKey] || 0) + 1;
    } else if (phone.brand.trim()) {
      counts[phone.brand.trim()] = (counts[phone.brand.trim()] || 0) + 1;
    }
  }
  return counts;
}

export function validatePhoneBrandInput(input: {
  name: string;
  mark?: string;
  accentColor: string;
  colorText: string;
  sortOrder?: string;
}): {
  valid: boolean;
  errors: Record<string, string>;
  normalizedColor: string;
  resolvedMark: string;
  normalizedAccent: string;
} {
  const errors: Record<string, string> = {};

  const name = input.name.trim();
  if (
    name.length < BLUEPRINT_LIMITS.phoneBrand.name.minLength ||
    name.length > BLUEPRINT_LIMITS.phoneBrand.name.maxLength
  ) {
    errors.name = `Brand name must be between ${BLUEPRINT_LIMITS.phoneBrand.name.minLength} and ${BLUEPRINT_LIMITS.phoneBrand.name.maxLength} characters.`;
  }

  const resolvedMark = (input.mark?.trim() || name).slice(
    0,
    BLUEPRINT_LIMITS.phoneBrand.mark.maxLength
  );
  if (!resolvedMark) {
    errors.mark = 'Short brand mark is required.';
  }

  const rawAccent = input.accentColor.trim() || '#1E3A8A';
  const normalizedAccent = rawAccent.startsWith('#') ? rawAccent : `#${rawAccent}`;
  if (
    normalizedAccent.length < BLUEPRINT_LIMITS.phoneBrand.accentColor.minLength ||
    normalizedAccent.length > BLUEPRINT_LIMITS.phoneBrand.accentColor.maxLength ||
    !BLUEPRINT_LIMITS.phoneBrand.accentColor.pattern.test(normalizedAccent)
  ) {
    errors.accentColor = 'Select a valid hex color (e.g. #2563EB).';
  }

  const colors = parseColorList(input.colorText);
  const normalizedColor = colors.join(', ');
  if (colors.length === 0) {
    errors.colors = 'Add at least one color (e.g. Black, Silver, Blue).';
  } else if (normalizedColor.length > BLUEPRINT_LIMITS.phoneBrand.colors.maxLength) {
    errors.colors = `Combined colors cannot exceed ${BLUEPRINT_LIMITS.phoneBrand.colors.maxLength} characters.`;
  }

  if (input.sortOrder !== undefined) {
    const sortNum = Number(input.sortOrder);
    if (
      !Number.isFinite(sortNum) ||
      sortNum < BLUEPRINT_LIMITS.phoneBrand.sortOrder.min ||
      sortNum > BLUEPRINT_LIMITS.phoneBrand.sortOrder.max
    ) {
      errors.sortOrder = `Order must be between ${BLUEPRINT_LIMITS.phoneBrand.sortOrder.min} and ${BLUEPRINT_LIMITS.phoneBrand.sortOrder.max}.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedColor,
    resolvedMark,
    normalizedAccent,
  };
}

export interface ParsedRamStorage {
  ram: string;
  storage: string;
  combined: string;
}

export function parseRamAndStorage(ramStorage: string): ParsedRamStorage {
  const cleaned = ramStorage.trim();
  if (!cleaned) {
    return { ram: '—', storage: '—', combined: '—' };
  }

  const primaryParts = cleaned
    .split(/\s*(?:·|\|)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (primaryParts.length >= 2) {
    return {
      ram: primaryParts[0],
      storage: primaryParts.slice(1).join(' · '),
      combined: cleaned,
    };
  }

  const parts = cleaned
    .split(/\s*(?:\/|\+|,)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    return {
      ram: parts[0],
      storage: parts.slice(1).join(' · '),
      combined: cleaned,
    };
  }

  if (/\bram\b/i.test(cleaned)) {
    return { ram: cleaned, storage: '—', combined: cleaned };
  }
  if (/(?:gb|tb|rom|nvme|ufs)/i.test(cleaned)) {
    return { ram: '—', storage: cleaned, combined: cleaned };
  }
  return { ram: cleaned, storage: '—', combined: cleaned };
}

export interface ParsedCameraSpecs {
  rearCamera: string;
  frontCamera: string;
}

export function parseCameraSpecs(
  cameraText: string,
  explicitFrontCamera = ''
): ParsedCameraSpecs {
  const cleanedCamera = cameraText.trim();
  const cleanedFront = explicitFrontCamera.trim();

  if (cleanedFront) {
    return {
      rearCamera: cleanedCamera || 'N/A',
      frontCamera: cleanedFront,
    };
  }

  if (!cleanedCamera) {
    return { rearCamera: 'N/A', frontCamera: 'N/A' };
  }

  const pipeParts = cleanedCamera
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (pipeParts.length >= 2) {
    const frontIdx = pipeParts.findIndex((p) => /\b(selfie|front)\b/i.test(p));
    if (frontIdx !== -1) {
      const frontPart = pipeParts[frontIdx];
      const rearParts = pipeParts.filter((_, idx) => idx !== frontIdx);
      return {
        rearCamera: rearParts.join(' · ') || 'N/A',
        frontCamera: frontPart,
      };
    }
  }

  return {
    rearCamera: cleanedCamera,
    frontCamera: 'N/A',
  };
}

export interface ResolvedPhoneFullSpecs {
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  display: string;
  processor: string;
  rearCamera: string;
  frontCamera: string;
  battery: string;
  network: string;
  os: string;
  fingerprintSensor: string;
  waterDustResistance: string;
  otherFeatures: string;
}

export interface ResolvedBookingDetails {
  booking: Booking;
  phoneName: string;
  modelName: string;
  brand: string;
  ram: string;
  storage: string;
  ramStorage: string;
  color: string;
  imageUrl: string;
  price: number;
  matchedPhone?: Phone;
  customerName: string;
  mobileNumber: string;
  bookingDate: string;
  bookingTime: string;
  accountName: string;
  accountEmail: string;
  fullSpecs: ResolvedPhoneFullSpecs;
}

export function resolveBookingDetails(
  booking: Booking,
  phones: Phone[],
  users: UserProfile[] = []
): ResolvedBookingDetails {
  const nameLower = booking.phoneName.trim().toLowerCase();
  const matchedPhone =
    phones.find((p) => p.id === booking.phoneId) ||
    phones.find((p) => p.name.trim().toLowerCase() === nameLower);

  const brand =
    (booking.phoneBrand || '').trim() ||
    (matchedPhone?.brand || '').trim() ||
    inferBrandFromPhoneName(booking.phoneName) ||
    '—';

  const rawRamStorage =
    (booking.phoneRamStorage || '').trim() ||
    (matchedPhone?.specs?.ramStorage || '').trim();
  const parsedMemory = parseRamAndStorage(rawRamStorage);

  const color =
    (booking.phoneColor || '').trim() ||
    (matchedPhone?.specs?.color || '').trim() ||
    '—';

  const imageUrl =
    (booking.phoneImageUrl || '').trim() ||
    (matchedPhone?.imageUrl || '').trim();

  const matchedUser = users.find((u) => u.uid === booking.userId);
  const modelName = matchedPhone?.name || booking.phoneName;
  const parsedCameras = parseCameraSpecs(
    matchedPhone?.specs?.camera || '',
    matchedPhone?.specs?.frontCamera || ''
  );

  const explicitNetwork = (matchedPhone?.specs?.network || '').trim();
  const network =
    explicitNetwork ||
    (/\b5g\b/i.test(modelName) ? '5G' : 'N/A');

  const fullSpecs: ResolvedPhoneFullSpecs = {
    brand: brand && brand !== '—' ? brand : 'N/A',
    model: modelName.trim() || 'N/A',
    ram: parsedMemory.ram && parsedMemory.ram !== '—' ? parsedMemory.ram : 'N/A',
    storage:
      parsedMemory.storage && parsedMemory.storage !== '—'
        ? parsedMemory.storage
        : 'N/A',
    color: color && color !== '—' ? color : 'N/A',
    display: (matchedPhone?.specs?.display || '').trim() || 'N/A',
    processor: (matchedPhone?.specs?.processor || '').trim() || 'N/A',
    rearCamera: parsedCameras.rearCamera,
    frontCamera: parsedCameras.frontCamera,
    battery: (matchedPhone?.specs?.battery || '').trim() || 'N/A',
    network,
    os: (matchedPhone?.specs?.os || '').trim() || 'N/A',
    fingerprintSensor: (matchedPhone?.specs?.fingerprintSensor || '').trim() || 'N/A',
    waterDustResistance:
      (matchedPhone?.specs?.waterDustResistance || '').trim() || 'N/A',
    otherFeatures: (matchedPhone?.specs?.otherFeatures || '').trim() || 'N/A',
  };

  return {
    booking,
    phoneName: booking.phoneName,
    modelName,
    brand,
    ram: parsedMemory.ram,
    storage: parsedMemory.storage,
    ramStorage: parsedMemory.combined,
    color,
    imageUrl,
    price: Number.isFinite(booking.phonePrice)
      ? booking.phonePrice
      : matchedPhone?.price || 0,
    matchedPhone,
    customerName: booking.customerName,
    mobileNumber: booking.mobileNumber,
    bookingDate: booking.bookingDate,
    bookingTime: booking.bookingTime,
    accountName: matchedUser?.fullName || booking.customerName,
    accountEmail: matchedUser?.email || '',
    fullSpecs,
  };
}

export function matchesBookingSearch(
  booking: Booking,
  details: ResolvedBookingDetails,
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const qDigits = rawQuery.replace(/\D/g, '');
  const mobileDigits = booking.mobileNumber.replace(/\D/g, '');

  if (qDigits.length >= 3 && mobileDigits.includes(qDigits)) {
    return true;
  }

  return (
    booking.mobileNumber.toLowerCase().includes(q) ||
    booking.customerName.toLowerCase().includes(q) ||
    booking.phoneName.toLowerCase().includes(q) ||
    booking.id.toLowerCase().includes(q) ||
    details.brand.toLowerCase().includes(q) ||
    details.color.toLowerCase().includes(q) ||
    details.ramStorage.toLowerCase().includes(q)
  );
}

export const MIN_TEMPORARY_BLOCK_HOURS = 1;
export const MAX_TEMPORARY_BLOCK_HOURS = 24 * 365;

export function isUserCurrentlyBlocked(
  block: UserBlockRecord | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!block || !block.blocked) return false;
  if (block.blockType === 'permanent') return true;
  if (
    block.blockType === 'temporary' &&
    typeof block.blockExpiresAtMs === 'number' &&
    Number.isFinite(block.blockExpiresAtMs)
  ) {
    return block.blockExpiresAtMs > nowMs;
  }
  return false;
}

export function computeTemporaryBlockExpiryMs(
  durationHours: number,
  nowMs = Date.now()
): number {
  const safeHours = Math.min(
    MAX_TEMPORARY_BLOCK_HOURS,
    Math.max(MIN_TEMPORARY_BLOCK_HOURS, Math.round(durationHours))
  );
  return nowMs + safeHours * 60 * 60 * 1000;
}

export function formatUserBlockExpiry(expiresAtMs?: number): string {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return '';
  try {
    return new Date(expiresAtMs).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(expiresAtMs).toISOString();
  }
}

export function formatBlockedUserMessage(
  block: UserBlockRecord,
  context: 'login' | 'booking' = 'login'
): string {
  const reason = (block.reason || '').trim();
  const reasonLine = reason ? ` Reason: ${reason}` : '';
  if (block.blockType === 'temporary' && block.blockExpiresAtMs) {
    const untilText = formatUserBlockExpiry(block.blockExpiresAtMs);
    return context === 'booking'
      ? `Your account is temporarily blocked until ${untilText} and cannot place bookings.${reasonLine}`
      : `Your account is temporarily blocked until ${untilText} and cannot log in.${reasonLine}`;
  }
  return context === 'booking'
    ? `Your account is permanently blocked by the store admin and cannot place bookings.${reasonLine}`
    : `Your account is permanently blocked by the store admin and cannot log in.${reasonLine}`;
}

export function validateUserBlockInput(
  input: UserBlockFormInput
): {
  valid: boolean;
  errors: Record<string, string>;
  sanitizedReason: string;
  parsedHours?: number;
} {
  const errors: Record<string, string> = {};
  const reason = input.reason.trim();

  if (reason.length < BLUEPRINT_LIMITS.blockReason.minLength) {
    errors.reason = `Please enter a reason (at least ${BLUEPRINT_LIMITS.blockReason.minLength} characters).`;
  } else if (reason.length > BLUEPRINT_LIMITS.blockReason.maxLength) {
    errors.reason = `Reason cannot exceed ${BLUEPRINT_LIMITS.blockReason.maxLength} characters.`;
  }

  let parsedHours: number | undefined;
  if (input.blockType === 'temporary') {
    const rawHours = Number(input.durationHours);
    if (
      !Number.isFinite(rawHours) ||
      rawHours < MIN_TEMPORARY_BLOCK_HOURS ||
      rawHours > MAX_TEMPORARY_BLOCK_HOURS
    ) {
      errors.durationHours = `Enter a temporary duration between ${MIN_TEMPORARY_BLOCK_HOURS} hour and ${MAX_TEMPORARY_BLOCK_HOURS} hours (365 days).`;
    } else {
      parsedHours = Math.round(rawHours);
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitizedReason: sanitizeText(reason, BLUEPRINT_LIMITS.blockReason.maxLength),
    parsedHours,
  };
}

export function filterUserManagementUsers(
  users: UserProfile[],
  blocksByUid: Record<string, UserBlockRecord | undefined>,
  options: {
    searchQuery?: string;
    statusFilter?: 'all' | 'active' | 'blocked';
    nowMs?: number;
  } = {}
): UserProfile[] {
  const q = (options.searchQuery || '').trim().toLowerCase();
  const qDigits = (options.searchQuery || '').replace(/\D/g, '');
  const statusFilter = options.statusFilter || 'all';
  const nowMs = options.nowMs ?? Date.now();

  return users.filter((user) => {
    const activeBlock = isUserCurrentlyBlocked(blocksByUid[user.uid], nowMs);
    if (statusFilter === 'active' && activeBlock) return false;
    if (statusFilter === 'blocked' && !activeBlock) return false;

    if (!q) return true;

    const phoneDigits = (user.phoneNumber || '').replace(/\D/g, '');
    if (qDigits.length >= 3 && phoneDigits.includes(qDigits)) {
      return true;
    }

    const blockReason = (blocksByUid[user.uid]?.reason || '').toLowerCase();
    return (
      user.fullName.toLowerCase().includes(q) ||
      user.email.toLowerCase().includes(q) ||
      user.phoneNumber.toLowerCase().includes(q) ||
      user.uid.toLowerCase().includes(q) ||
      blockReason.includes(q)
    );
  });
}

export const DEFAULT_RESTORED_BOOKING_IMAGE =
  '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg';
export const MAX_ARCHIVED_BOOKINGS_PER_USER = 100;

export function sanitizeArchivedBookingSnapshot(
  raw: Record<string, unknown>,
  docId: string,
  fallbackCreatedAtMs = 0,
  fallbackUpdatedAtMs = 0
): ArchivedBookingSnapshot {
  const rawImg = typeof raw.phoneImageUrl === 'string' ? raw.phoneImageUrl.trim() : '';
  const safeImg =
    rawImg.startsWith('data:image/') || rawImg.length > 500 || !isValidSafeImageUrl(rawImg)
      ? ''
      : rawImg;

  const phoneBrand =
    typeof raw.phoneBrand === 'string'
      ? sanitizeText(raw.phoneBrand, BLUEPRINT_LIMITS.brand.maxLength)
      : '';
  const phoneRamStorage =
    typeof raw.phoneRamStorage === 'string'
      ? sanitizeText(raw.phoneRamStorage, BLUEPRINT_LIMITS.specs.ramStorage)
      : '';
  const phoneColor =
    typeof raw.phoneColor === 'string'
      ? sanitizeText(raw.phoneColor, BLUEPRINT_LIMITS.specs.color)
      : '';

  const rawPrice = Number(raw.phonePrice || 0);
  const clampedPrice = Number.isFinite(rawPrice)
    ? Math.min(
        BLUEPRINT_LIMITS.price.max,
        Math.max(BLUEPRINT_LIMITS.price.min, Math.round(rawPrice))
      )
    : BLUEPRINT_LIMITS.price.min;

  const rawPhoneName = sanitizeText(
    String(raw.phoneName || 'Smartphone'),
    BLUEPRINT_LIMITS.phoneName.maxLength
  );
  const phoneName =
    rawPhoneName.length >= BLUEPRINT_LIMITS.phoneName.minLength
      ? rawPhoneName
      : 'Smartphone';

  const rawCustomerName = sanitizeText(
    String(raw.customerName || 'Customer'),
    BLUEPRINT_LIMITS.customerName.maxLength
  );
  const customerName =
    rawCustomerName.length >= BLUEPRINT_LIMITS.customerName.minLength
      ? rawCustomerName
      : 'Customer';

  const rawMobile = sanitizeText(
    String(raw.mobileNumber || ''),
    BLUEPRINT_LIMITS.mobileNumber.maxLength
  );
  const mobileNumber = BLUEPRINT_LIMITS.mobileNumber.pattern.test(rawMobile)
    ? rawMobile
    : '0000000000';

  const rawDate = sanitizeText(
    String(raw.bookingDate || ''),
    BLUEPRINT_LIMITS.bookingDate.maxLength
  );
  const bookingDate = BLUEPRINT_LIMITS.bookingDate.pattern.test(rawDate)
    ? rawDate
    : getTodayIsoDate();

  const rawTime = sanitizeText(
    String(raw.bookingTime || '10:00 AM'),
    BLUEPRINT_LIMITS.bookingTime.maxLength
  );
  const bookingTime =
    rawTime.length >= BLUEPRINT_LIMITS.bookingTime.minLength
      ? rawTime
      : '10:00 AM';

  return {
    id: sanitizeText(String(raw.id || docId), BLUEPRINT_LIMITS.id.maxLength),
    phoneId: sanitizeText(
      String(raw.phoneId || slugifyPhoneId(phoneName)),
      BLUEPRINT_LIMITS.id.maxLength
    ),
    phoneName,
    phonePrice: clampedPrice,
    phoneImageUrl: safeImg,
    ...(phoneBrand ? { phoneBrand } : {}),
    ...(phoneRamStorage ? { phoneRamStorage } : {}),
    ...(phoneColor ? { phoneColor } : {}),
    customerName,
    mobileNumber,
    bookingDate,
    bookingTime,
    status: normalizeBookingStatus(raw.status),
    createdAtMs: Number.isFinite(Number(fallbackCreatedAtMs)) ? Math.max(0, Number(fallbackCreatedAtMs)) : 0,
    updatedAtMs: Number.isFinite(Number(fallbackUpdatedAtMs)) ? Math.max(0, Number(fallbackUpdatedAtMs)) : 0,
  };
}

export function resolveRestoredBookingImageUrl(
  archivedImageUrl: string | undefined,
  phoneId: string,
  phoneName: string,
  phones: Phone[]
): string {
  const trimmed = (archivedImageUrl || '').trim();
  if (trimmed && isValidSafeImageUrl(trimmed)) {
    return trimmed;
  }
  const nameLower = phoneName.trim().toLowerCase();
  const matched =
    phones.find((p) => p.id === phoneId) ||
    phones.find((p) => p.name.trim().toLowerCase() === nameLower);
  if (matched && isValidSafeImageUrl(matched.imageUrl)) {
    return matched.imageUrl;
  }
  return DEFAULT_RESTORED_BOOKING_IMAGE;
}

export function formatDeletedAccountDate(deletedAtMs?: number): string {
  if (!deletedAtMs || !Number.isFinite(deletedAtMs) || deletedAtMs <= 0) {
    return 'Recently deleted';
  }
  try {
    return new Date(deletedAtMs).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(deletedAtMs).toISOString();
  }
}

export function filterDeletedUserArchives(
  archives: DeletedUserArchive[],
  rawQuery = ''
): DeletedUserArchive[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return archives;
  const qDigits = rawQuery.replace(/\D/g, '');

  return archives.filter((entry) => {
    if (qDigits.length >= 3) {
      const mobileDigits = (entry.phoneNumber || '').replace(/\D/g, '');
      if (mobileDigits.includes(qDigits)) return true;
    }
    const formattedDate = formatDeletedAccountDate(entry.deletedAtMs).toLowerCase();
    return (
      entry.email.toLowerCase().includes(q) ||
      entry.fullName.toLowerCase().includes(q) ||
      entry.phoneNumber.toLowerCase().includes(q) ||
      entry.deletedUid.toLowerCase().includes(q) ||
      formattedDate.includes(q)
    );
  });
}

export function resolveBookingColor(
  phoneColorText: string,
  selectedColor?: string
): string {
  const options = parseColorList(phoneColorText);
  const requested = (selectedColor || '').trim();
  if (requested && options.length > 0) {
    const matched = options.find(
      (opt) => opt.toLowerCase() === requested.toLowerCase()
    );
    if (matched) return matched;
  }
  if (options.length === 1) {
    return options[0];
  }
  if (options.length > 1) {
    return options[0];
  }
  return phoneColorText.trim();
}

export type StoreRouteView =
  | 'home'
  | 'phones'
  | 'bookings'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'admin';

const VIEW_TO_PATH: Record<StoreRouteView, string> = {
  home: '/',
  phones: '/phones',
  bookings: '/bookings',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  admin: '/admin',
};

export function pathToActiveView(pathname: string): StoreRouteView {
  const normalized = (pathname || '/')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '') || '/';

  switch (normalized) {
    case '/phones':
      return 'phones';
    case '/bookings':
    case '/my-bookings':
      return 'bookings';
    case '/about':
      return 'about';
    case '/contact':
      return 'contact';
    case '/privacy':
    case '/privacy-policy':
      return 'privacy';
    case '/terms':
    case '/terms-and-conditions':
      return 'terms';
    case '/admin':
      return 'admin';
    default:
      return 'home';
  }
}

export function activeViewToPath(view: StoreRouteView): string {
  return VIEW_TO_PATH[view] || '/';
}


