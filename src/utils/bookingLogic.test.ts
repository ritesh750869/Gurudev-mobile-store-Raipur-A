import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_TIME_SLOTS,
  DEFAULT_RESTORED_BOOKING_IMAGE,
  buildFallbackUserProfile,
  canUserCancelBooking,
  computeAdminMetrics,
  computeTemporaryBlockExpiryMs,
  countPhonesByBrand,
  dedupeBrandNames,
  filterBookingsByCutoff,
  filterCustomerUsers,
  filterDeletedUserArchives,
  filterPhones,
  filterUserManagementUsers,
  filterVisibleBookingsForAdmin,
  formatBlockedUserMessage,
  formatColorList,
  formatDeletedAccountDate,
  formatDisplayDate,
  formatINR,
  formatReadableBookingDate,
  inferBrandFromPhoneName,
  isBookingBeforeCutoff,
  isOwnerEmail,
  isUserCurrentlyBlocked,
  matchesBookingSearch,
  matchesPhoneBrand,
  normalizeBookingStatus,
  activeViewToPath,
  parseCameraSpecs,
  parseColorList,
  parseRamAndStorage,
  pathToActiveView,
  resolveBookingColor,
  resolveBookingDetails,
  resolveHeaderDisplayName,
  resolveRestoredBookingImageUrl,
  sanitizeArchivedBookingSnapshot,
  slugifyPhoneId,
  sortStorefrontPhones,
  validateBannerInput,
  validateBookingInput,
  validatePhoneInput,
  validatePhoneBrandInput,
  validatePhoneNameEntry,
  validateUserBlockInput,
} from './bookingLogic';
import { stripBackgroundFromImageData } from './imageBackground';
import {
  ADMIN_ALREADY_LOGIN_MESSAGE,
  ADMIN_LOCKOUT_DURATION_MS,
  ADMIN_MAX_ACTIVE_DEVICES,
  ADMIN_MAX_FAILED_ATTEMPTS,
  BOOKING_COOLDOWN_MS,
  BOOKING_RATE_WINDOW_MS,
  DUPLICATE_BOOKING_WINDOW_MS,
  MAX_BOOKINGS_PER_WINDOW,
  MAX_IMAGE_UPLOAD_BYTES,
  PRIMARY_STORE_ADMIN_EMAIL,
  SECONDARY_ADMIN_PERSONAL_EMAIL,
  arePairedDualAdminEmails,
  buildBookingSubmissionFingerprint,
  canSignInOnThisDevice,
  checkBookingRateLimit,
  checkDuplicateBookingFingerprint,
  clearActiveDeviceLogin,
  clearBookingFingerprintsForTesting,
  clearBookingRateLimit,
  clearBoundDeviceLoginForTesting,
  clearDeviceLockAfterAccountDeletion,
  computeServerBookingRateLimitPlan,
  CUSTOMER_ALREADY_LOGIN_MESSAGE,
  evaluateAdminDeviceLogin,
  evaluateAdminDeviceLogout,
  evaluateCustomerDeviceBinding,
  formatDeletedAccountMessage,
  formatLockoutRemaining,
  formatSafeErrorForBoundary,
  generateAdminDeviceId,
  generateBookingAttemptId,
  generateCustomerDeviceId,
  getActiveDeviceLogin,
  getAdminLockoutState,
  getBoundDeviceLogin,
  getOrCreateAdminDeviceId,
  getOrCreateCustomerDeviceId,
  getSafeDisplayImageUrl,
  getStoredAdminDeviceId,
  getStoredCustomerDeviceId,
  isDualAdminDeviceEmail,
  isPrivateOrLoopbackHost,
  resolveOptimizedDisplayImageUrl,
  resolveResponsiveBannerSrcSet,
  isValidAdminDeviceId,
  isValidSafeImageUrl,
  normalizeEmailToDeletedAccountId,
  recordActiveDeviceLogin,
  recordBookingAttempt,
  recordBookingFingerprint,
  recordFailedAdminAttempt,
  redactErrorForConsoleLog,
  resetAdminLockout,
  resolveAppCheckSiteKey,
  sanitizeUiErrorMessage,
  setAdminDeviceIdForTesting,
  setCustomerDeviceIdForTesting,
  validateUploadedImageFile,
} from './security';
import {
  STORE_LOCATION,
  buildStoreGoogleMapsDirectionsUrl,
} from '../data/storeLocation';
import type {
  Booking,
  DeletedUserArchive,
  Phone,
  UserBlockRecord,
  UserProfile,
} from '../types/store';

const samplePhones: Phone[] = [
  {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    brand: 'Apple',
    price: 119900,
    imageUrl: '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg',
    status: 'Available',
    published: true,
    featured: true,
    specs: {
      display: '6.3" Super Retina XDR OLED 120Hz',
      processor: 'Apple A18 Pro (3nm)',
      ramStorage: '8GB RAM · 256GB NVMe',
      camera: '48MP Fusion + 48MP Ultra Wide + 12MP 5x Telephoto',
      battery: '3582 mAh · MagSafe & 30W Fast Charge',
      os: 'iOS 18',
      color: 'Desert Titanium',
    },
  },
  {
    id: 'oneplus-13r',
    name: 'OnePlus 13R',
    brand: 'OnePlus',
    price: 69999,
    imageUrl: '/src/assets/images/phone_oneplus_13r_1795585106041.jpg',
    status: 'Out of Stock',
    published: true,
    featured: true,
    specs: {
      display: '6.78" LTPO AMOLED 120Hz',
      processor: 'Snapdragon 8 Gen 3',
      ramStorage: '12GB RAM · 256GB UFS 4.0',
      camera: '50MP Sony LYT-700 + 50MP Telephoto + 8MP Ultra Wide',
      battery: '6000 mAh · 80W SuperVOOC',
      os: 'OxygenOS 15 (Android 15)',
      color: 'Astral Emerald',
    },
  },
  {
    id: 'draft-phone',
    name: 'Hidden Concept Phone',
    brand: 'Samsung',
    price: 99999,
    imageUrl: '/src/assets/images/phone_galaxy_s24_1795585102758.jpg',
    status: 'Available',
    published: false,
    featured: false,
    specs: {
      display: '6.8" AMOLED',
      processor: 'Snapdragon 8 Elite',
      ramStorage: '12GB · 512GB',
      camera: '200MP Quad',
      battery: '5000 mAh',
      os: 'Android 15',
      color: 'Titanium Gray',
    },
  },
];

test('formatINR formats Indian currency grouping cleanly without decimals', () => {
  assert.equal(formatINR(119900), '₹1,19,900');
  assert.equal(formatINR(69999), '₹69,999');
});

test('formatDisplayDate converts YYYY-MM-DD to DD-MM-YYYY', () => {
  assert.equal(formatDisplayDate('2026-11-27'), '27-11-2026');
});

test('validateBookingInput enforces required fields, 10-digit mobile, and non-past dates', () => {
  const emptyResult = validateBookingInput(
    {
      customerName: '',
      mobileNumber: '',
      bookingDate: '',
      bookingTime: '',
    },
    '2026-11-24'
  );
  assert.equal(emptyResult.valid, false);
  assert.ok(emptyResult.errors.customerName);
  assert.ok(emptyResult.errors.mobileNumber);
  assert.ok(emptyResult.errors.bookingDate);
  assert.ok(emptyResult.errors.bookingTime);

  const pastDateResult = validateBookingInput(
    {
      customerName: 'Ritesh Kumar',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-20',
      bookingTime: '05:30 PM',
    },
    '2026-11-24'
  );
  assert.equal(pastDateResult.valid, false);
  assert.match(pastDateResult.errors.bookingDate || '', /past/i);

  const validResult = validateBookingInput(
    {
      customerName: 'Ritesh Kumar',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-27',
      bookingTime: '05:30 PM',
    },
    '2026-11-24'
  );
  assert.equal(validResult.valid, true);
  assert.deepEqual(validResult.errors, {});
});

test('validatePhoneInput validates price bounds and required specs', () => {
  const invalid = validatePhoneInput({
    name: 'A',
    brand: '',
    price: '500',
    imageUrl: '',
    status: 'Available',
    published: true,
    featured: false,
    specs: {
      display: '',
      processor: 'A18',
      ramStorage: '256GB',
      camera: '48MP',
      battery: '4000mAh',
      os: 'iOS 18',
      color: 'Blue',
    },
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.brand);
  assert.ok(invalid.errors.price);
  assert.ok(invalid.errors['specs.display']);

  const valid = validatePhoneInput({
    name: 'iPhone 16 Pro',
    brand: 'Apple',
    price: '119900',
    imageUrl: '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg',
    status: 'Available',
    published: true,
    featured: true,
    specs: {
      display: '6.3" OLED',
      processor: 'A18 Pro',
      ramStorage: '8GB · 256GB',
      camera: '48MP Triple',
      battery: '3582 mAh',
      os: 'iOS 18',
      color: 'Blue Titanium',
    },
  });
  assert.equal(valid.valid, true);
});

test('canUserCancelBooking allows Pending and Confirm Booking but blocks terminal states', () => {
  assert.equal(normalizeBookingStatus('Accepted'), 'Confirm Booking');
  assert.equal(normalizeBookingStatus('Confirm Booking'), 'Confirm Booking');
  assert.equal(normalizeBookingStatus('Out of Stock'), 'Out of Stock');
  assert.equal(normalizeBookingStatus('Cancelled'), 'Cancelled');
  assert.equal(normalizeBookingStatus('Pending'), 'Pending');

  assert.equal(canUserCancelBooking('Pending'), true);
  assert.equal(canUserCancelBooking('Confirm Booking'), true);
  assert.equal(canUserCancelBooking('Out of Stock'), false);
  assert.equal(canUserCancelBooking('Rejected'), false);
  assert.equal(canUserCancelBooking('Cancelled'), false);
});

test('filterPhones filters unpublished items by default and supports search/brand/stock', () => {
  const publicPhones = filterPhones(samplePhones, { onlyPublished: true });
  assert.equal(publicPhones.length, 2);

  const appleOnly = filterPhones(samplePhones, { brand: 'Apple', onlyPublished: true });
  assert.equal(appleOnly.length, 1);
  assert.equal(appleOnly[0].id, 'iphone-16-pro');

  const outOfStock = filterPhones(samplePhones, { availability: 'Out of Stock', onlyPublished: true });
  assert.equal(outOfStock.length, 1);
  assert.equal(outOfStock[0].id, 'oneplus-13r');

  const adminAll = filterPhones(samplePhones, { onlyPublished: false });
  assert.equal(adminAll.length, 3);
});

test('computeAdminMetrics counts phones, bookings, and users accurately', () => {
  const bookings: Booking[] = [
    {
      id: 'b1',
      userId: 'u1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Ritesh Kumar',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-27',
      bookingTime: '05:30 PM',
      status: 'Pending',
    },
    {
      id: 'b2',
      userId: 'u2',
      phoneId: 'oneplus-13r',
      phoneName: 'OnePlus 13R',
      phonePrice: 69999,
      phoneImageUrl: '/img2.jpg',
      customerName: 'Ajay Sharma',
      mobileNumber: '9123456780',
      bookingDate: '2026-11-25',
      bookingTime: '02:00 PM',
      status: 'Confirm Booking',
    },
  ];
  const users: UserProfile[] = [
    { uid: 'u1', fullName: 'Ritesh Kumar', email: 'ritesh@example.com', phoneNumber: '9876543210', role: 'customer' },
  ];

  const metrics = computeAdminMetrics(samplePhones, bookings, users);
  assert.equal(metrics.totalPhones, 3);
  assert.equal(metrics.availablePhones, 2);
  assert.equal(metrics.publishedPhones, 2);
  assert.equal(metrics.totalBookings, 2);
  assert.equal(metrics.pendingBookings, 1);
  assert.equal(metrics.confirmedBookings, 1);
  assert.equal(metrics.totalUsers, 1);
});

test('slugifyPhoneId generates Firestore-safe document IDs', () => {
  assert.equal(slugifyPhoneId('iPhone 16 Pro Max (256GB)'), 'iphone-16-pro-max-256gb');
});

test('validateBannerInput validates required fields and sortOrder bounds', () => {
  const invalid = validateBannerInput({
    title: 'A',
    subtitle: '',
    description: '',
    ctaLabel: 'X',
    brandTag: 'Apple',
    targetBrand: 'Apple',
    imageUrl: '',
    active: true,
    sortOrder: '1500',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.subtitle);
  assert.ok(invalid.errors.ctaLabel);
  assert.ok(invalid.errors.imageUrl);
  assert.ok(invalid.errors.sortOrder);

  const valid = validateBannerInput({
    title: 'iPhone 16 Pro',
    subtitle: 'More Power. More Possibilities.',
    description: 'Discover the latest flagship smartphone.',
    ctaLabel: 'Book Now',
    brandTag: 'Apple',
    targetBrand: 'Apple',
    imageUrl: '/src/assets/images/hero_flagship_phones_1795585104989.jpg',
    active: true,
    sortOrder: '0',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('isOwnerEmail requires exact verified store owner email match', () => {
  assert.equal(isOwnerEmail('gurudevmobilestore@gmail.com', true, 'gurudevmobilestore@gmail.com'), true);
  assert.equal(isOwnerEmail('GURUDEVMOBILESTORE@GMAIL.COM', true, 'gurudevmobilestore@gmail.com'), true);
  assert.equal(isOwnerEmail('gurudevmobilestore@gmail.com', false, 'gurudevmobilestore@gmail.com'), false);
  assert.equal(isOwnerEmail('rkgemar437@gmail.com', true, 'gurudevmobilestore@gmail.com'), false);
  assert.equal(isOwnerEmail('customer@gmail.com', true, 'gurudevmobilestore@gmail.com'), false);
});

test('buildFallbackUserProfile synchronously hydrates persistent session profile from Auth user', () => {
  const customerProfile = buildFallbackUserProfile(
    {
      uid: 'cust_123',
      email: 'ritesh@gmail.com',
      displayName: 'Ritesh Kumar',
      emailVerified: true,
    },
    'gurudevmobilestore@gmail.com'
  );
  assert.deepEqual(customerProfile, {
    uid: 'cust_123',
    fullName: 'Ritesh Kumar',
    email: 'ritesh@gmail.com',
    phoneNumber: '',
    role: 'customer',
  });

  const previousOwnerNowCustomer = buildFallbackUserProfile(
    {
      uid: 'prev_owner',
      email: 'rkgemar437@gmail.com',
      displayName: 'Previous User',
      emailVerified: true,
    },
    'gurudevmobilestore@gmail.com'
  );
  assert.equal(previousOwnerNowCustomer.role, 'customer');

  const adminProfile = buildFallbackUserProfile(
    {
      uid: 'owner_1',
      email: 'gurudevmobilestore@gmail.com',
      displayName: 'Ritesh',
      emailVerified: true,
    },
    'gurudevmobilestore@gmail.com'
  );
  assert.equal(adminProfile.role, 'admin');
  assert.equal(adminProfile.fullName, 'Gurudev');

  assert.equal(
    resolveHeaderDisplayName({ ...adminProfile, fullName: 'Ritesh' }, true),
    'Gurudev'
  );
  assert.equal(resolveHeaderDisplayName(customerProfile, false), 'Ritesh Kumar');
});

function createSyntheticPhoneRgba(
  width: number,
  height: number,
  bgRgb: [number, number, number],
  bodyRgb: [number, number, number],
  screenRgb: [number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inOuterBody = x >= 8 && x <= width - 9 && y >= 6 && y <= height - 7;
      const inInnerScreen = x >= 11 && x <= width - 12 && y >= 9 && y <= height - 10;
      const [r, g, b] = inInnerScreen ? screenRgb : inOuterBody ? bodyRgb : bgRgb;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return data;
}

test('stripBackgroundFromImageData removes white and colored backgrounds while preserving phone and white screen details', () => {
  // Case 1: Dark phone with bright white inner screen display on pure white background
  const whiteBg = createSyntheticPhoneRgba(
    32,
    32,
    [255, 255, 255],
    [35, 38, 45],
    [255, 255, 255]
  );
  const res1 = stripBackgroundFromImageData(whiteBg, 32, 32);
  assert.equal(res1.changed, true);
  // Corner background must be transparent
  assert.equal(whiteBg[3], 0);
  // Inner pure-white screen center pixel (16, 16) must stay completely opaque and pure white!
  const centerIdx = (16 * 32 + 16) * 4;
  assert.equal(whiteBg[centerIdx], 255);
  assert.equal(whiteBg[centerIdx + 1], 255);
  assert.equal(whiteBg[centerIdx + 2], 255);
  assert.equal(whiteBg[centerIdx + 3], 255);

  // Case 2: Colored background (e.g. warm yellow/amber backdrop) around a blue phone
  const yellowBg = createSyntheticPhoneRgba(
    32,
    32,
    [245, 210, 90],
    [30, 80, 180],
    [18, 25, 42]
  );
  const res2 = stripBackgroundFromImageData(yellowBg, 32, 32);
  assert.equal(res2.changed, true);
  assert.equal(yellowBg[3], 0);
  assert.equal(yellowBg[centerIdx], 18);
  assert.equal(yellowBg[centerIdx + 1], 25);
  assert.equal(yellowBg[centerIdx + 2], 42);
  assert.equal(yellowBg[centerIdx + 3], 255);
  assert.ok(res2.foregroundBounds);
  assert.equal(res2.foregroundBounds.minX, 8);
  assert.equal(res2.foregroundBounds.maxX, 23);
});

test('parseColorList, formatColorList, and inferBrandFromPhoneName handle phone names & colors cleanly', () => {
  assert.deepEqual(
    parseColorList(' Desert Titanium , Black Titanium , desert titanium ,  '),
    ['Desert Titanium', 'Black Titanium']
  );
  assert.equal(
    formatColorList(['Blue Titanium', 'Black Titanium', 'blue titanium']),
    'Blue Titanium, Black Titanium'
  );
  assert.equal(inferBrandFromPhoneName('iPhone 17 Pro Max'), 'Apple');
  assert.equal(inferBrandFromPhoneName('Samsung Galaxy S25 Ultra'), 'Samsung');
  assert.equal(inferBrandFromPhoneName('iQOO Neo 10R'), 'iQOO');

  const invalid = validatePhoneNameEntry({
    name: 'A',
    brand: '',
    colorText: '   ',
    price: '100',
    isNew: true,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.brand);
  assert.ok(invalid.errors.colors);
  assert.ok(invalid.errors.price);

  const valid = validatePhoneNameEntry({
    name: 'iPhone 17 Pro',
    brand: 'Apple',
    colorText: 'Desert Titanium, Natural Titanium',
    price: '129900',
    isNew: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedColor, 'Desert Titanium, Natural Titanium');
});

test('countPhonesByBrand counts phone models per brand case-insensitively', () => {
  const counts = countPhonesByBrand(samplePhones, ['Apple', 'OnePlus', 'Samsung', 'Xiaomi', 'iQOO']);
  assert.equal(counts.Apple, 1);
  assert.equal(counts.OnePlus, 1);
  assert.equal(counts.Samsung, 1);
  assert.equal(counts.Xiaomi, 0);
  assert.equal(counts.iQOO, 0);
});

test('validatePhoneBrandInput validates brand name, hex accent color, and colors list', () => {
  const invalid = validatePhoneBrandInput({
    name: 'A',
    accentColor: 'not-a-hex',
    colorText: '  ',
    sortOrder: '0',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.accentColor);
  assert.ok(invalid.errors.colors);

  const valid = validatePhoneBrandInput({
    name: 'Apple',
    accentColor: '#111827',
    colorText: 'Blue Titanium, Black Titanium, blue titanium',
    sortOrder: '0',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.resolvedMark, 'Apple');
  assert.equal(valid.normalizedColor, 'Blue Titanium, Black Titanium');
});

test('STORE_LOCATION and buildStoreGoogleMapsDirectionsUrl expose exact store address and Google Maps directions URL', () => {
  const fullAddress = STORE_LOCATION.addressLines.join(' ');
  assert.ok(fullAddress.includes('6J6V+777 Danish Hair Cut'));
  assert.ok(fullAddress.includes('Chorasiya Colony Road, Opposite Radhaswami Traders'));
  assert.ok(fullAddress.includes('Krishna Nagar, Santoshi Nagar, Raipur'));
  assert.ok(fullAddress.includes('Mathpurena, Chhattisgarh – 492001, India.'));

  const mapsUrl = buildStoreGoogleMapsDirectionsUrl();
  assert.equal(mapsUrl, 'https://maps.app.goo.gl/KRAp8HKRcW3hmmqU6');
});

test('BOOKING_TIME_SLOTS includes every hourly slot from 10:00 AM to 10:00 PM', () => {
  assert.deepEqual([...BOOKING_TIME_SLOTS], [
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
  ]);
});

test('validateUploadedImageFile accepts only JPEG, PNG, and WebP files up to 5 MB', () => {
  assert.equal(
    validateUploadedImageFile({ type: 'image/jpeg', size: 1024 * 500, name: 'phone.jpg' }).valid,
    true
  );
  assert.equal(
    validateUploadedImageFile({ type: 'image/png', size: MAX_IMAGE_UPLOAD_BYTES, name: 'phone.png' }).valid,
    true
  );
  assert.equal(
    validateUploadedImageFile({ type: 'image/webp', size: 2048, name: 'phone.webp' }).valid,
    true
  );

  // Reject oversized (> 5 MB)
  const tooBig = validateUploadedImageFile({
    type: 'image/jpeg',
    size: MAX_IMAGE_UPLOAD_BYTES + 1,
    name: 'huge.jpg',
  });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error || '', /5 MB/i);

  // Reject SVG, GIF, HTML, PDF, and zero-byte files
  assert.equal(
    validateUploadedImageFile({ type: 'image/svg+xml', size: 512, name: 'xss.svg' }).valid,
    false
  );
  assert.equal(
    validateUploadedImageFile({ type: 'image/gif', size: 1024, name: 'anim.gif' }).valid,
    false
  );
  assert.equal(
    validateUploadedImageFile({ type: 'text/html', size: 256, name: 'page.html' }).valid,
    false
  );
  assert.equal(
    validateUploadedImageFile({ type: 'image/png', size: 512, name: 'disguised.svg' }).valid,
    false
  );
  assert.equal(
    validateUploadedImageFile({ type: 'image/png', size: 0, name: 'empty.png' }).valid,
    false
  );
});

test('isValidSafeImageUrl and form validators block dangerous URI schemes while allowing safe photos', () => {
  assert.equal(isValidSafeImageUrl('https://cdn.example.com/iphone.jpg'), true);
  assert.equal(isValidSafeImageUrl('/src/assets/images/phone_iphone_16_pro_1795585104988.jpg'), true);
  assert.equal(isValidSafeImageUrl('/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.png'), true);
  assert.equal(isValidSafeImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4'), true);

  assert.equal(isValidSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isValidSafeImageUrl('http://insecure.example.com/phone.jpg'), false);
  assert.equal(isValidSafeImageUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
  assert.equal(isValidSafeImageUrl('data:text/html;base64,PGI+'), false);
  assert.equal(isValidSafeImageUrl('/src/assets/images/../../etc/passwd'), false);
  assert.equal(getSafeDisplayImageUrl('javascript:alert(1)'), '');
  assert.equal(getSafeDisplayImageUrl('blob:http://localhost:3000/abc-123'), 'blob:http://localhost:3000/abc-123');

  const xssPhoneValidation = validatePhoneInput({
    name: 'iPhone 16 Pro',
    brand: 'Apple',
    price: '119900',
    imageUrl: 'javascript:alert(document.cookie)',
    status: 'Available',
    published: true,
    featured: true,
    specs: {
      display: '6.3" OLED',
      processor: 'A18 Pro',
      ramStorage: '8GB · 256GB',
      camera: '48MP Triple',
      battery: '3582 mAh',
      os: 'iOS 18',
      color: 'Blue Titanium',
    },
  });
  assert.equal(xssPhoneValidation.valid, false);
  assert.ok(xssPhoneValidation.errors.imageUrl);

  const svgBannerValidation = validateBannerInput({
    title: 'iPhone 16 Pro',
    subtitle: 'Flagship',
    description: 'Latest model',
    ctaLabel: 'Book Now',
    brandTag: 'Apple',
    targetBrand: 'Apple',
    imageUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
    active: true,
    sortOrder: '0',
  });
  assert.equal(svgBannerValidation.valid, false);
  assert.ok(svgBannerValidation.errors.imageUrl);
});

test('Admin sign-in locks for 15 minutes after 5 failed attempts and automatically unlocks afterward', () => {
  resetAdminLockout();
  const t0 = 1_700_000_000_000;

  assert.equal(getAdminLockoutState(t0).isLocked, false);
  assert.equal(getAdminLockoutState(t0).remainingAttempts, ADMIN_MAX_FAILED_ATTEMPTS);

  for (let i = 1; i <= 4; i++) {
    const state = recordFailedAdminAttempt(t0 + i * 1000);
    assert.equal(state.isLocked, false);
    assert.equal(state.failedAttempts, i);
    assert.equal(state.remainingAttempts, ADMIN_MAX_FAILED_ATTEMPTS - i);
  }

  const fifthFailTs = t0 + 5000;
  const lockedState = recordFailedAdminAttempt(fifthFailTs);
  assert.equal(lockedState.isLocked, true);
  assert.equal(lockedState.remainingAttempts, 0);
  assert.equal(lockedState.remainingMs, ADMIN_LOCKOUT_DURATION_MS);
  assert.equal(formatLockoutRemaining(lockedState.remainingMs), '15:00');

  // Still locked 14 minutes later
  const midway = getAdminLockoutState(fifthFailTs + 14 * 60 * 1000);
  assert.equal(midway.isLocked, true);
  assert.equal(formatLockoutRemaining(midway.remainingMs), '01:00');

  // Unlocks automatically after 15 minutes
  const expired = getAdminLockoutState(fifthFailTs + ADMIN_LOCKOUT_DURATION_MS + 1);
  assert.equal(expired.isLocked, false);
  assert.equal(expired.failedAttempts, 0);
  assert.equal(expired.remainingAttempts, ADMIN_MAX_FAILED_ATTEMPTS);

  resetAdminLockout();
});

test('checkBookingRateLimit throttles rapid bursts and limits per-user bookings within 15 minutes', () => {
  clearBookingRateLimit();
  const baseTs = 1_700_000_000_000;
  const userA = 'cust_user_a';
  const userB = 'cust_user_b';

  assert.equal(checkBookingRateLimit(userA, baseTs).allowed, true);
  recordBookingAttempt(userA, baseTs);

  // Immediate retry within cooldown window is blocked
  const burstCheck = checkBookingRateLimit(userA, baseTs + 2000);
  assert.equal(burstCheck.allowed, false);
  assert.match(burstCheck.reason || '', /wait/i);

  // Different customer userB is not affected
  assert.equal(checkBookingRateLimit(userB, baseTs + 2000).allowed, true);

  // Space out remaining allowed bookings past cooldown up to MAX_BOOKINGS_PER_WINDOW
  for (let i = 1; i < MAX_BOOKINGS_PER_WINDOW; i++) {
    const ts = baseTs + i * (BOOKING_COOLDOWN_MS + 1000);
    assert.equal(checkBookingRateLimit(userA, ts).allowed, true);
    recordBookingAttempt(userA, ts);
  }

  // 6th booking inside 15-minute window is rejected
  const overWindowTs = baseTs + MAX_BOOKINGS_PER_WINDOW * (BOOKING_COOLDOWN_MS + 1000);
  const limitCheck = checkBookingRateLimit(userA, overWindowTs);
  assert.equal(limitCheck.allowed, false);
  assert.match(limitCheck.reason || '', /limit reached/i);

  // Once 15-minute window expires, bookings work again
  assert.equal(
    checkBookingRateLimit(userA, baseTs + BOOKING_RATE_WINDOW_MS + 60_000).allowed,
    true
  );

  clearBookingRateLimit();
});

test('filterCustomerUsers hides owner and legacy admin accounts while preserving real customers', () => {
  const mixedUsers: UserProfile[] = [
    {
      uid: 'owner_uid',
      fullName: 'Store Owner',
      email: 'gurudevmobilestore@gmail.com',
      phoneNumber: '9826100001',
      role: 'admin',
    },
    {
      uid: 'legacy_uid',
      fullName: 'Legacy Admin',
      email: 'RKGEMAR437@GMAIL.COM',
      phoneNumber: '9826100002',
      role: 'customer',
    },
    {
      uid: 'other_admin',
      fullName: 'Accidental Admin',
      email: 'random@example.com',
      phoneNumber: '9826100003',
      role: 'admin',
    },
    {
      uid: 'cust_1',
      fullName: 'Ritesh Kumar',
      email: 'ritesh@example.com',
      phoneNumber: '9876543210',
      role: 'customer',
    },
    {
      uid: 'cust_2',
      fullName: 'Neha Verma',
      email: 'neha@example.com',
      phoneNumber: '9811122233',
      role: 'customer',
    },
  ];

  const customersOnly = filterCustomerUsers(mixedUsers);
  assert.deepEqual(
    customersOnly.map((u) => u.uid),
    ['cust_1', 'cust_2']
  );

  const metrics = computeAdminMetrics(samplePhones, [], mixedUsers);
  assert.equal(metrics.totalUsers, 2);
});

test('filterVisibleBookingsForAdmin excludes legacy admin activity and updates booking KPI counts accurately', () => {
  const bookings: Booking[] = [
    {
      id: 'b_cust_1',
      userId: 'cust_1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Ritesh Kumar',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-27',
      bookingTime: '11:00 AM',
      status: 'Pending',
    },
    {
      id: 'b_cust_2',
      userId: 'cust_2',
      phoneId: 'oneplus-13r',
      phoneName: 'OnePlus 13R',
      phonePrice: 69999,
      phoneImageUrl: '/img2.jpg',
      customerName: 'Ajay Sharma',
      mobileNumber: '9123456780',
      bookingDate: '2026-11-28',
      bookingTime: '02:00 PM',
      status: 'Confirm Booking',
    },
    {
      id: 'b_legacy_test',
      userId: 'legacy_uid',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Test Legacy',
      mobileNumber: '9999999999',
      bookingDate: '2026-11-27',
      bookingTime: '10:00 AM',
      status: 'Rejected',
    },
  ];

  const visible = filterVisibleBookingsForAdmin(bookings, ['legacy_uid']);
  assert.deepEqual(
    visible.map((b) => b.id),
    ['b_cust_1', 'b_cust_2']
  );

  const metrics = computeAdminMetrics(samplePhones, bookings, [], {
    excludedBookingUserIds: ['legacy_uid'],
  });
  assert.equal(metrics.totalBookings, 2);
  assert.equal(metrics.pendingBookings, 1);
  assert.equal(metrics.confirmedBookings, 1);
  assert.equal(metrics.rejectedBookings, 0);
});

test('computeAdminMetrics tracks Out of Stock and Cancelled bookings accurately', () => {
  const bookings: Booking[] = [
    {
      id: 'b_pending',
      userId: 'cust_1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Ritesh Kumar',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-27',
      bookingTime: '11:00 AM',
      status: 'Pending',
    },
    {
      id: 'b_confirmed',
      userId: 'cust_2',
      phoneId: 'oneplus-13r',
      phoneName: 'OnePlus 13R',
      phonePrice: 69999,
      phoneImageUrl: '/img2.jpg',
      customerName: 'Ajay Sharma',
      mobileNumber: '9123456780',
      bookingDate: '2026-11-28',
      bookingTime: '02:00 PM',
      status: 'Confirm Booking',
    },
    {
      id: 'b_oos',
      userId: 'cust_3',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Neha Verma',
      mobileNumber: '9811122233',
      bookingDate: '2026-11-29',
      bookingTime: '04:00 PM',
      status: 'Out of Stock',
    },
    {
      id: 'b_cancelled',
      userId: 'cust_4',
      phoneId: 'oneplus-13r',
      phoneName: 'OnePlus 13R',
      phonePrice: 69999,
      phoneImageUrl: '/img2.jpg',
      customerName: 'Rahul Patel',
      mobileNumber: '9822233344',
      bookingDate: '2026-11-30',
      bookingTime: '06:00 PM',
      status: 'Cancelled',
    },
  ];

  const metrics = computeAdminMetrics(samplePhones, bookings, []);
  assert.equal(metrics.totalBookings, 4);
  assert.equal(metrics.pendingBookings, 1);
  assert.equal(metrics.confirmedBookings, 1);
  assert.equal(metrics.outOfStockBookings, 1);
  assert.equal(metrics.cancelledBookings, 1);
  assert.equal(metrics.rejectedBookings, 0);
});

test('parseRamAndStorage parses multi-format RAM/Storage strings cleanly', () => {
  assert.deepEqual(parseRamAndStorage('8GB RAM · 256GB NVMe'), {
    ram: '8GB RAM',
    storage: '256GB NVMe',
    combined: '8GB RAM · 256GB NVMe',
  });
  assert.deepEqual(parseRamAndStorage('12GB / 512GB'), {
    ram: '12GB',
    storage: '512GB',
    combined: '12GB / 512GB',
  });
  assert.deepEqual(parseRamAndStorage('256GB'), {
    ram: '—',
    storage: '256GB',
    combined: '256GB',
  });
  assert.deepEqual(parseRamAndStorage('   '), {
    ram: '—',
    storage: '—',
    combined: '—',
  });
});

test('resolveBookingDetails merges booking snapshot fields and falls back to catalog & user lookup for legacy bookings', () => {
  const users: UserProfile[] = [
    {
      uid: 'cust_1',
      fullName: 'Ritesh Account',
      email: 'ritesh@example.com',
      phoneNumber: '9876543210',
      role: 'customer',
    },
  ];

  const snapshotBooking: Booking = {
    id: 'b_snap',
    userId: 'cust_1',
    phoneId: 'iphone-16-pro',
    phoneName: 'iPhone 16 Pro',
    phonePrice: 119900,
    phoneImageUrl: '/snap.jpg',
    phoneBrand: 'Apple',
    phoneRamStorage: '8GB RAM · 512GB NVMe',
    phoneColor: 'Black Titanium',
    customerName: 'Ritesh Kumar',
    mobileNumber: '9876543210',
    bookingDate: '2026-11-27',
    bookingTime: '05:00 PM',
    status: 'Pending',
  };

  const resolvedSnapshot = resolveBookingDetails(snapshotBooking, samplePhones, users);
  assert.equal(resolvedSnapshot.brand, 'Apple');
  assert.equal(resolvedSnapshot.ram, '8GB RAM');
  assert.equal(resolvedSnapshot.storage, '512GB NVMe');
  assert.equal(resolvedSnapshot.color, 'Black Titanium');
  assert.equal(resolvedSnapshot.imageUrl, '/snap.jpg');
  assert.equal(resolvedSnapshot.accountName, 'Ritesh Account');
  assert.equal(resolvedSnapshot.accountEmail, 'ritesh@example.com');

  const legacyBooking: Booking = {
    id: 'b_legacy',
    userId: 'unknown_user',
    phoneId: 'oneplus-13r',
    phoneName: 'OnePlus 13R',
    phonePrice: 69999,
    phoneImageUrl: '',
    customerName: 'Vikram Singh',
    mobileNumber: '9988776655',
    bookingDate: '2026-11-28',
    bookingTime: '11:00 AM',
    status: 'Out of Stock',
  };

  const resolvedLegacy = resolveBookingDetails(legacyBooking, samplePhones, users);
  assert.equal(resolvedLegacy.brand, 'OnePlus');
  assert.equal(resolvedLegacy.ram, '12GB RAM');
  assert.equal(resolvedLegacy.storage, '256GB UFS 4.0');
  assert.equal(resolvedLegacy.color, 'Astral Emerald');
  assert.equal(resolvedLegacy.imageUrl, '/src/assets/images/phone_oneplus_13r_1795585106041.jpg');
  assert.equal(resolvedLegacy.accountName, 'Vikram Singh');
  assert.equal(resolvedLegacy.accountEmail, '');
  assert.equal(resolvedLegacy.fullSpecs.ram, '12GB RAM');
  assert.equal(resolvedLegacy.fullSpecs.storage, '256GB UFS 4.0');
  assert.equal(resolvedLegacy.fullSpecs.display, '6.78" LTPO AMOLED 120Hz');
  assert.equal(resolvedLegacy.fullSpecs.processor, 'Snapdragon 8 Gen 3');
  assert.equal(resolvedLegacy.fullSpecs.rearCamera, '50MP Sony LYT-700 + 50MP Telephoto + 8MP Ultra Wide');
  assert.equal(resolvedLegacy.fullSpecs.frontCamera, 'N/A');
  assert.equal(resolvedLegacy.fullSpecs.network, 'N/A');
  assert.equal(resolvedLegacy.fullSpecs.fingerprintSensor, 'N/A');
  assert.equal(resolvedLegacy.fullSpecs.waterDustResistance, 'N/A');
  assert.equal(resolvedLegacy.fullSpecs.otherFeatures, 'N/A');
});

test('parseCameraSpecs and fullSpecs extract real optional product specs without inventing missing values', () => {
  assert.deepEqual(
    parseCameraSpecs('50MP (OIS) + 8MP | 16MP Selfie'),
    { rearCamera: '50MP (OIS) + 8MP', frontCamera: '16MP Selfie' }
  );
  assert.deepEqual(
    parseCameraSpecs('50MP + 48MP', '10.5MP Selfie'),
    { rearCamera: '50MP + 48MP', frontCamera: '10.5MP Selfie' }
  );
  assert.deepEqual(
    parseCameraSpecs('48MP Fusion + 48MP Ultra Wide'),
    { rearCamera: '48MP Fusion + 48MP Ultra Wide', frontCamera: 'N/A' }
  );
  assert.deepEqual(
    parseCameraSpecs(''),
    { rearCamera: 'N/A', frontCamera: 'N/A' }
  );

  const enrichedPhone: Phone = {
    id: 'iqoo-neo-10r',
    name: 'iQOO Neo 10R 5G',
    brand: 'iQOO',
    price: 31000,
    imageUrl: '/img.jpg',
    status: 'Available',
    published: true,
    featured: true,
    specs: {
      display: '6.78" AMOLED, 1.5K Resolution, 144Hz Refresh Rate',
      processor: 'Snapdragon 8s Gen 3',
      ramStorage: '8GB · 128GB / 256GB',
      camera: '50MP (OIS) + 8MP',
      frontCamera: '16MP Selfie',
      battery: '6400mAh, 80W Fast Charging',
      network: '5G, 4G VoLTE',
      os: 'Android 15, Funtouch OS',
      color: 'Inferno Red, Titanium Chrome',
      fingerprintSensor: 'In-Display Fingerprint',
      waterDustResistance: 'IP64 Dust & Water Resistance',
      otherFeatures: 'Stereo Speakers, IR Blaster',
    },
  };

  const booking: Booking = {
    id: 'bk_1',
    userId: 'u1',
    phoneId: 'iqoo-neo-10r',
    phoneName: 'iQOO Neo 10R 5G',
    phonePrice: 31000,
    phoneImageUrl: '/img.jpg',
    customerName: 'Ritesh',
    mobileNumber: '6268513185',
    bookingDate: '2026-11-28',
    bookingTime: '11:00 AM',
    status: 'Pending',
  };

  const resolved = resolveBookingDetails(booking, [enrichedPhone], []);
  assert.deepEqual(resolved.fullSpecs, {
    brand: 'iQOO',
    model: 'iQOO Neo 10R 5G',
    ram: '8GB',
    storage: '128GB / 256GB',
    color: 'Inferno Red, Titanium Chrome',
    display: '6.78" AMOLED, 1.5K Resolution, 144Hz Refresh Rate',
    processor: 'Snapdragon 8s Gen 3',
    rearCamera: '50MP (OIS) + 8MP',
    frontCamera: '16MP Selfie',
    battery: '6400mAh, 80W Fast Charging',
    network: '5G, 4G VoLTE',
    os: 'Android 15, Funtouch OS',
    fingerprintSensor: 'In-Display Fingerprint',
    waterDustResistance: 'IP64 Dust & Water Resistance',
    otherFeatures: 'Stereo Speakers, IR Blaster',
  });

  // Unmatched deleted catalog phone falls back strictly to N/A for unavailable specs
  const orphanedBooking: Booking = {
    id: 'bk_orphan',
    userId: 'u2',
    phoneId: 'deleted-phone',
    phoneName: 'Redmi Note 14',
    phonePrice: 18999,
    phoneImageUrl: '/img.jpg',
    customerName: 'Ajay',
    mobileNumber: '9876543210',
    bookingDate: '2026-11-29',
    bookingTime: '02:00 PM',
    status: 'Pending',
  };

  const resolvedOrphan = resolveBookingDetails(orphanedBooking, [enrichedPhone], []);
  assert.equal(resolvedOrphan.fullSpecs.brand, 'Redmi');
  assert.equal(resolvedOrphan.fullSpecs.ram, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.storage, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.display, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.processor, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.rearCamera, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.frontCamera, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.battery, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.network, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.os, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.fingerprintSensor, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.waterDustResistance, 'N/A');
  assert.equal(resolvedOrphan.fullSpecs.otherFeatures, 'N/A');
});

test('isBookingBeforeCutoff and filterBookingsByCutoff remove old pre-reset bookings while preserving all future bookings', () => {
  const cutoffMs = 1_795_868_515_000;

  // Before cutoff -> removed
  assert.equal(isBookingBeforeCutoff(cutoffMs - 1, cutoffMs), true);
  assert.equal(isBookingBeforeCutoff(0, cutoffMs), true);
  assert.equal(isBookingBeforeCutoff(undefined, cutoffMs), true);

  // At or after cutoff -> preserved forever
  assert.equal(isBookingBeforeCutoff(cutoffMs, cutoffMs), false);
  assert.equal(isBookingBeforeCutoff(cutoffMs + 5000, cutoffMs), false);

  // Unresolved cutoff -> do not filter anything
  assert.equal(isBookingBeforeCutoff(cutoffMs - 1000, null), false);

  const mixedBookings: Booking[] = [
    {
      id: 'bk_old_1',
      userId: 'u1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'Old Customer',
      mobileNumber: '9876543210',
      bookingDate: '2026-11-27',
      bookingTime: '11:00 AM',
      status: 'Confirm Booking',
      createdAtMs: cutoffMs - 86_400_000,
    },
    {
      id: 'bk_new_1',
      userId: 'u1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: '/img.jpg',
      customerName: 'New Customer',
      mobileNumber: '9876543211',
      bookingDate: '2026-11-29',
      bookingTime: '02:00 PM',
      status: 'Pending',
      createdAtMs: cutoffMs + 1000,
    },
  ];

  const filtered = filterBookingsByCutoff(mixedBookings, cutoffMs);
  assert.deepEqual(
    filtered.map((b) => b.id),
    ['bk_new_1']
  );
});

test('formatReadableBookingDate formats YYYY-MM-DD cleanly for booking slips', () => {
  assert.equal(formatReadableBookingDate('2026-11-30'), '30 Nov 2026');
  assert.equal(formatReadableBookingDate('2026-01-05'), '5 Jan 2026');
  assert.equal(formatReadableBookingDate('invalid-date'), 'invalid-date');
});

test('matchesBookingSearch matches normalized mobile numbers, customer names, and phone models', () => {
  const sampleBooking: Booking = {
    id: 'bk_search_1',
    userId: 'u_rahul',
    phoneId: 'iphone-16-pro',
    phoneName: 'iPhone 16 Pro',
    phonePrice: 119900,
    phoneImageUrl: '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg',
    customerName: 'Rahul Sharma',
    mobileNumber: '+91 98765 43210',
    bookingDate: '2026-11-30',
    bookingTime: '02:00 PM',
    status: 'Confirm Booking',
  };
  const details = resolveBookingDetails(sampleBooking, samplePhones, []);

  assert.equal(matchesBookingSearch(sampleBooking, details, '9876543210'), true);
  assert.equal(matchesBookingSearch(sampleBooking, details, '98765 43210'), true);
  assert.equal(matchesBookingSearch(sampleBooking, details, 'Rahul'), true);
  assert.equal(matchesBookingSearch(sampleBooking, details, 'iPhone 16'), true);
  assert.equal(matchesBookingSearch(sampleBooking, details, 'Desert Titanium'), true);
  assert.equal(matchesBookingSearch(sampleBooking, details, '9999999999'), false);
});

test('single-device login security binds device to first Gmail even after sign out and blocks any other Gmail with Already Logged In', () => {
  clearBoundDeviceLoginForTesting();

  // No active login or bound Gmail -> allowed
  const initialCheck = canSignInOnThisDevice(null);
  assert.equal(initialCheck.allowed, true);
  assert.equal(initialCheck.activeLock, null);
  assert.equal(initialCheck.boundLock, null);

  // First Gmail logs in -> both active session and permanent bound Gmail recorded
  const lock = recordActiveDeviceLogin({ uid: 'uid-1', email: 'first@gmail.com' }, 10_000);
  assert.equal(lock?.email, 'first@gmail.com');
  assert.equal(getActiveDeviceLogin(null)?.email, 'first@gmail.com');
  assert.equal(getBoundDeviceLogin()?.email, 'first@gmail.com');

  // Attempting to log in again before signing out -> blocked with Already Login
  const prePopupBlock = canSignInOnThisDevice(null);
  assert.equal(prePopupBlock.allowed, false);
  assert.equal(prePopupBlock.reason, 'active-session');
  assert.equal(prePopupBlock.message, CUSTOMER_ALREADY_LOGIN_MESSAGE);

  // Attempting to switch to a second Gmail -> blocked with Already Login
  const secondGmailBlock = canSignInOnThisDevice(null, 'second@gmail.com');
  assert.equal(secondGmailBlock.allowed, false);
  assert.equal(secondGmailBlock.message, 'Already Login');

  // After signing out -> active session cleared, but permanent bound Gmail remains first@gmail.com
  clearActiveDeviceLogin();
  assert.equal(getActiveDeviceLogin(null), null);
  assert.equal(getBoundDeviceLogin()?.email, 'first@gmail.com');

  // Pre-popup check allows opening chooser so original Gmail can sign back in
  assert.equal(canSignInOnThisDevice(null).allowed, true);

  // Original Gmail logs back in after sign out -> allowed across repeated sign-out/login cycles
  assert.equal(canSignInOnThisDevice(null, 'FIRST@gmail.com').allowed, true);
  assert.equal(
    recordActiveDeviceLogin({ uid: 'uid-1', email: 'first@gmail.com' }, 20_000)?.email,
    'first@gmail.com'
  );
  clearActiveDeviceLogin();
  assert.equal(canSignInOnThisDevice(null, 'first@gmail.com').allowed, true);

  // Any other Gmail after sign out -> still blocked with Already Login
  const secondAfterSignOut = canSignInOnThisDevice(null, 'second@gmail.com');
  assert.equal(secondAfterSignOut.allowed, false);
  assert.equal(secondAfterSignOut.reason, 'device-bound');
  assert.equal(secondAfterSignOut.message, 'Already Login');
  assert.equal(recordActiveDeviceLogin({ uid: 'uid-2', email: 'second@gmail.com' }), null);

  clearBoundDeviceLoginForTesting();
});

test('isValidSafeImageUrl and isPrivateOrLoopbackHost block loopback and private internal HTTPS hosts', () => {
  assert.equal(isPrivateOrLoopbackHost('localhost'), true);
  assert.equal(isPrivateOrLoopbackHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('169.254.169.254'), true);
  assert.equal(isPrivateOrLoopbackHost('192.168.1.10'), true);
  assert.equal(isPrivateOrLoopbackHost('10.0.0.5'), true);
  assert.equal(isPrivateOrLoopbackHost('172.16.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('[::1]'), true);
  assert.equal(isPrivateOrLoopbackHost('cdn.example.com'), false);

  assert.equal(isValidSafeImageUrl('https://localhost/phone.png'), false);
  assert.equal(isValidSafeImageUrl('https://127.0.0.1:8080/phone.png'), false);
  assert.equal(isValidSafeImageUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isValidSafeImageUrl('https://192.168.1.1/admin.png'), false);
  assert.equal(isValidSafeImageUrl('https://10.0.0.1/internal.jpg'), false);
  assert.equal(isValidSafeImageUrl('https://[::1]/local.webp'), false);
  assert.equal(isValidSafeImageUrl('https://images.unsplash.com/photo-12345.jpg'), true);
});

test('production error redaction hides customer PII, uids, and internal paths while keeping friendly messages', () => {
  const sampleErrInfo = {
    error: 'FirebaseError: Missing or insufficient permissions at projects/demo/databases/(default)/documents/bookings/bk_1',
    operationType: 'get',
    path: 'bookings/bk_1',
    authInfo: {
      userId: 'uid_secret_123',
      email: 'customer@gmail.com',
      providerInfo: [{ providerId: 'google.com', email: 'customer@gmail.com' }],
    },
  };

  const prodLog = redactErrorForConsoleLog(sampleErrInfo, true);
  assert.equal(prodLog.includes('customer@gmail.com'), false);
  assert.equal(prodLog.includes('uid_secret_123'), false);
  assert.equal(prodLog.includes('bookings/bk_1'), false);

  const devLog = redactErrorForConsoleLog(sampleErrInfo, false);
  assert.equal(devLog.includes('bookings/bk_1'), true);

  const prodBoundaryMsg = formatSafeErrorForBoundary(JSON.stringify(sampleErrInfo), true);
  assert.equal(prodBoundaryMsg.includes('bookings/bk_1'), false);
  assert.match(prodBoundaryMsg, /Access restricted/i);

  const prodGenericTech = sanitizeUiErrorMessage(
    'FirebaseError: internal crash at projects/secret/databases/db/documents/users/123',
    true
  );
  assert.equal(prodGenericTech.includes('projects/secret'), false);
  assert.match(prodGenericTech, /could not be completed/i);

  // User-facing validation messages remain clear in production
  assert.equal(
    sanitizeUiErrorMessage('Please wait 8 seconds before placing another booking.', true),
    'Please wait 8 seconds before placing another booking.'
  );
});

test('computeServerBookingRateLimitPlan enforces 8s cooldown, 5-per-15m cap, and clock-skew-safe reset', () => {
  const t0 = 1_700_000_000_000;

  // No existing server doc -> creates count 1
  assert.deepEqual(computeServerBookingRateLimitPlan(null, t0), {
    allowed: true,
    mode: 'create',
    nextCount: 1,
  });

  // Within 8s cooldown -> denied
  const withinCooldown = computeServerBookingRateLimitPlan(
    { lastBookingAtMs: t0, windowStartAtMs: t0, countInWindow: 1 },
    t0 + 3000
  );
  assert.equal(withinCooldown.allowed, false);

  // Past 8s cooldown and under 5 bookings -> increments count cleanly
  const incrementStep = computeServerBookingRateLimitPlan(
    { lastBookingAtMs: t0, windowStartAtMs: t0, countInWindow: 2 },
    t0 + 10_000
  );
  assert.deepEqual(incrementStep, {
    allowed: true,
    mode: 'increment',
    nextCount: 3,
  });

  // At 5 bookings within 15m -> denied
  const capped = computeServerBookingRateLimitPlan(
    { lastBookingAtMs: t0 + 60_000, windowStartAtMs: t0, countInWindow: 5 },
    t0 + 120_000
  );
  assert.equal(capped.allowed, false);
  if (!capped.allowed) {
    assert.match(capped.reason, /limit reached/i);
  }

  // After 15m + 15s skew buffer -> resets window cleanly to 1
  const resetStep = computeServerBookingRateLimitPlan(
    { lastBookingAtMs: t0 + 60_000, windowStartAtMs: t0, countInWindow: 5 },
    t0 + BOOKING_RATE_WINDOW_MS + 20_000
  );
  assert.deepEqual(resetStep, {
    allowed: true,
    mode: 'reset',
    nextCount: 1,
  });
});

test('resolveAppCheckSiteKey accepts valid reCAPTCHA v3 keys and ignores empty or placeholder strings', () => {
  assert.equal(resolveAppCheckSiteKey('', ''), '');
  assert.equal(resolveAppCheckSiteKey('MY_RECAPTCHA_SITE_KEY', ''), '');
  assert.equal(resolveAppCheckSiteKey('placeholder-key-value-12345', ''), '');
  assert.equal(resolveAppCheckSiteKey('short', 'too-short'), '');

  const validSiteKey = '6LcMockValidReCaptchaV3SiteKey1234567890';
  assert.equal(resolveAppCheckSiteKey(validSiteKey, ''), validSiteKey);
  assert.equal(resolveAppCheckSiteKey('', validSiteKey), validSiteKey);
  assert.equal(
    resolveAppCheckSiteKey(`  ${validSiteKey}  `, '6LcFallbackSiteKey0987654321abcdefghij'),
    validSiteKey
  );
});

test('gurudevmobilestore@gmail.com has zero login, repeat, or multi-device restrictions while customer Gmail restrictions stay enforced', () => {
  clearBoundDeviceLoginForTesting();

  assert.equal(isDualAdminDeviceEmail(PRIMARY_STORE_ADMIN_EMAIL), true);
  assert.equal(isDualAdminDeviceEmail(SECONDARY_ADMIN_PERSONAL_EMAIL), true);
  assert.equal(isDualAdminDeviceEmail('customer@gmail.com'), false);
  assert.equal(
    arePairedDualAdminEmails(PRIMARY_STORE_ADMIN_EMAIL, SECONDARY_ADMIN_PERSONAL_EMAIL),
    true
  );
  assert.equal(
    arePairedDualAdminEmails(PRIMARY_STORE_ADMIN_EMAIL, 'customer@gmail.com'),
    false
  );

  // 1. Personal Gmail signs in first -> allowed cleanly as customer (NOT admin)
  const personalLock = recordActiveDeviceLogin(
    { uid: 'personal_uid', email: SECONDARY_ADMIN_PERSONAL_EMAIL },
    10_000
  );
  assert.equal(personalLock?.email, SECONDARY_ADMIN_PERSONAL_EMAIL);
  const personalProfile = buildFallbackUserProfile(
    {
      uid: 'personal_uid',
      email: SECONDARY_ADMIN_PERSONAL_EMAIL,
      displayName: 'Personal User',
      emailVerified: true,
    },
    PRIMARY_STORE_ADMIN_EMAIL
  );
  assert.equal(personalProfile.role, 'customer');
  assert.equal(isOwnerEmail(SECONDARY_ADMIN_PERSONAL_EMAIL, true, PRIMARY_STORE_ADMIN_EMAIL), false);

  // Admin Gmail can sign in AT ANY TIME without restrictions even if a customer session existed
  assert.equal(canSignInOnThisDevice(null, PRIMARY_STORE_ADMIN_EMAIL).allowed, true);
  assert.equal(
    canSignInOnThisDevice(
      { uid: 'personal_uid', email: SECONDARY_ADMIN_PERSONAL_EMAIL },
      PRIMARY_STORE_ADMIN_EMAIL
    ).allowed,
    true
  );

  // 2. Admin Gmail signs in -> receives admin role, NEVER creates any active or bound device lock
  clearActiveDeviceLogin();
  assert.equal(canSignInOnThisDevice(null, PRIMARY_STORE_ADMIN_EMAIL).allowed, true);
  const adminLock = recordActiveDeviceLogin(
    { uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL },
    20_000
  );
  assert.equal(adminLock, null);
  assert.equal(
    getActiveDeviceLogin({ uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL }),
    null
  );
  // Personal Gmail bound lock stays intact cleanly
  assert.equal(getBoundDeviceLogin()?.email, SECONDARY_ADMIN_PERSONAL_EMAIL);

  const adminProfile = buildFallbackUserProfile(
    {
      uid: 'owner_uid',
      email: PRIMARY_STORE_ADMIN_EMAIL,
      displayName: 'Store Owner',
      emailVerified: true,
    },
    PRIMARY_STORE_ADMIN_EMAIL
  );
  assert.equal(adminProfile.role, 'admin');
  assert.equal(isOwnerEmail(PRIMARY_STORE_ADMIN_EMAIL, true, PRIMARY_STORE_ADMIN_EMAIL), true);

  // Repeated / simultaneous Admin logins without sign-out are ALWAYS allowed
  assert.equal(
    canSignInOnThisDevice({ uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL }).allowed,
    true
  );
  assert.equal(
    canSignInOnThisDevice(
      { uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL },
      PRIMARY_STORE_ADMIN_EMAIL
    ).allowed,
    true
  );
  assert.equal(
    canSignInOnThisDevice(
      { uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL },
      'GURUDEVMOBILESTORE@GMAIL.COM'
    ).allowed,
    true
  );

  // 3. Switch back to Personal Gmail -> allowed cleanly as customer
  clearActiveDeviceLogin();
  assert.equal(canSignInOnThisDevice(null, SECONDARY_ADMIN_PERSONAL_EMAIL).allowed, true);
  assert.equal(
    recordActiveDeviceLogin({ uid: 'personal_uid', email: SECONDARY_ADMIN_PERSONAL_EMAIL }, 30_000)
      ?.email,
    SECONDARY_ADMIN_PERSONAL_EMAIL
  );

  // 4. Unrelated 3rd customer Gmail after sign out -> still blocked with Already Login
  clearActiveDeviceLogin();
  const thirdAccountAttempt = canSignInOnThisDevice(null, 'otheruser@gmail.com');
  assert.equal(thirdAccountAttempt.allowed, false);
  assert.equal(thirdAccountAttempt.reason, 'device-bound');
  assert.equal(thirdAccountAttempt.message, 'Already Login');
  assert.equal(recordActiveDeviceLogin({ uid: 'uid-3', email: 'otheruser@gmail.com' }), null);

  // 5. Device bound to customer@gmail.com -> gurudevmobilestore@gmail.com still logs in freely across devices,
  // while another customer Gmail stays blocked and gurudevmobilestore@gmail.com never binds the device
  clearBoundDeviceLoginForTesting();
  assert.equal(
    canSignInOnThisDevice(null, PRIMARY_STORE_ADMIN_EMAIL).allowed,
    true
  );
  assert.equal(
    recordActiveDeviceLogin({ uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL }, 35_000),
    null
  );
  assert.equal(getBoundDeviceLogin(), null);

  // Now a normal customer logs in on a phone -> binds that phone to customer1, blocks customer2, still allows Admin
  assert.equal(
    recordActiveDeviceLogin({ uid: 'cust_1', email: 'customer1@gmail.com' }, 40_000)?.email,
    'customer1@gmail.com'
  );
  clearActiveDeviceLogin();
  assert.equal(canSignInOnThisDevice(null, 'othercustomer@gmail.com').allowed, false);
  assert.equal(canSignInOnThisDevice(null, PRIMARY_STORE_ADMIN_EMAIL).allowed, true);
  assert.equal(
    recordActiveDeviceLogin({ uid: 'owner_uid', email: PRIMARY_STORE_ADMIN_EMAIL }, 50_000),
    null
  );
  // Customer bound lock remains customer1@gmail.com -> customer1 can log back in, othercustomer cannot
  assert.equal(canSignInOnThisDevice(null, 'customer1@gmail.com').allowed, true);
  assert.equal(canSignInOnThisDevice(null, 'othercustomer@gmail.com').allowed, false);

  clearBoundDeviceLoginForTesting();
});

test('clearDeviceLockAfterAccountDeletion clears device lock so another Gmail can sign in after deletion while sign-out keeps lock intact', () => {
  clearBoundDeviceLoginForTesting();

  // Customer Muskan logs in on device
  const lock = recordActiveDeviceLogin(
    { uid: 'muskan_uid', email: 'muskan@gmail.com' },
    10_000
  );
  assert.equal(lock?.email, 'muskan@gmail.com');

  // Normal Sign Out preserves the device bound lock
  clearActiveDeviceLogin();
  assert.equal(getBoundDeviceLogin()?.email, 'muskan@gmail.com');
  assert.equal(canSignInOnThisDevice(null, 'newcustomer@gmail.com').allowed, false);

  // Muskan logs back in, then deletes her account
  recordActiveDeviceLogin({ uid: 'muskan_uid', email: 'muskan@gmail.com' }, 20_000);
  clearDeviceLockAfterAccountDeletion();

  // Both active session and bound device lock are cleared so another Gmail can sign in or create an account
  assert.equal(getActiveDeviceLogin(null), null);
  assert.equal(getBoundDeviceLogin(), null);
  assert.equal(canSignInOnThisDevice(null).allowed, true);
  assert.equal(canSignInOnThisDevice(null, 'newcustomer@gmail.com').allowed, true);

  const nextLock = recordActiveDeviceLogin(
    { uid: 'new_uid', email: 'newcustomer@gmail.com' },
    30_000
  );
  assert.equal(nextLock?.email, 'newcustomer@gmail.com');

  clearBoundDeviceLoginForTesting();
});

test('isUserCurrentlyBlocked handles permanent, temporary active, temporary expired, and unblocked records cleanly', () => {
  const nowMs = 1_800_000_000_000;

  assert.equal(isUserCurrentlyBlocked(null, nowMs), false);
  assert.equal(isUserCurrentlyBlocked(undefined, nowMs), false);

  const permanentBlock: UserBlockRecord = {
    uid: 'cust_perm',
    email: 'spam@gmail.com',
    fullName: 'Spam User',
    blocked: true,
    blockType: 'permanent',
    reason: 'Repeated fake bookings',
    blockedByEmail: 'gurudevmobilestore@gmail.com',
  };
  assert.equal(isUserCurrentlyBlocked(permanentBlock, nowMs), true);

  const unblockedRecord: UserBlockRecord = {
    ...permanentBlock,
    blocked: false,
  };
  assert.equal(isUserCurrentlyBlocked(unblockedRecord, nowMs), false);

  const activeTemporaryBlock: UserBlockRecord = {
    uid: 'cust_temp',
    email: 'temp@gmail.com',
    fullName: 'Temp User',
    blocked: true,
    blockType: 'temporary',
    reason: 'Unverified inquiry cooldown',
    blockedByEmail: 'gurudevmobilestore@gmail.com',
    blockExpiresAtMs: computeTemporaryBlockExpiryMs(24, nowMs),
  };
  assert.equal(isUserCurrentlyBlocked(activeTemporaryBlock, nowMs), true);
  assert.equal(isUserCurrentlyBlocked(activeTemporaryBlock, nowMs + 23 * 3600_000), true);
  assert.equal(isUserCurrentlyBlocked(activeTemporaryBlock, nowMs + 24 * 3600_000), false);
  assert.equal(isUserCurrentlyBlocked(activeTemporaryBlock, nowMs + 25 * 3600_000), false);
});

test('validateUserBlockInput enforces mandatory reason and valid temporary hours', () => {
  const missingReason = validateUserBlockInput({
    blockType: 'permanent',
    reason: 'hi',
    durationHours: '',
  });
  assert.equal(missingReason.valid, false);
  assert.ok(missingReason.errors.reason);

  const invalidHours = validateUserBlockInput({
    blockType: 'temporary',
    reason: 'No show for 3 confirmed pickups',
    durationHours: '0',
  });
  assert.equal(invalidHours.valid, false);
  assert.ok(invalidHours.errors.durationHours);

  const validTemporary = validateUserBlockInput({
    blockType: 'temporary',
    reason: '  Multiple cancelled reservations   ',
    durationHours: '72',
  });
  assert.equal(validTemporary.valid, true);
  assert.equal(validTemporary.sanitizedReason, 'Multiple cancelled reservations');
  assert.equal(validTemporary.parsedHours, 72);

  const validPermanent = validateUserBlockInput({
    blockType: 'permanent',
    reason: 'Abusive conduct reported at store counter',
    durationHours: '',
  });
  assert.equal(validPermanent.valid, true);
  assert.equal(validPermanent.parsedHours, undefined);
});

test('formatBlockedUserMessage formats clear login and booking denial details with reason', () => {
  const permMsgLogin = formatBlockedUserMessage(
    {
      uid: 'u1',
      email: 'cust@gmail.com',
      fullName: 'Customer',
      blocked: true,
      blockType: 'permanent',
      reason: 'Fake phone numbers used repeatedly',
      blockedByEmail: 'gurudevmobilestore@gmail.com',
    },
    'login'
  );
  assert.match(permMsgLogin, /permanently blocked/i);
  assert.match(permMsgLogin, /cannot log in/i);
  assert.match(permMsgLogin, /Fake phone numbers used repeatedly/);

  const tempMsgBooking = formatBlockedUserMessage(
    {
      uid: 'u2',
      email: 'cust2@gmail.com',
      fullName: 'Customer 2',
      blocked: true,
      blockType: 'temporary',
      reason: 'Pending store verification',
      blockedByEmail: 'gurudevmobilestore@gmail.com',
      blockExpiresAtMs: 1_800_086_400_000,
    },
    'booking'
  );
  assert.match(tempMsgBooking, /temporarily blocked/i);
  assert.match(tempMsgBooking, /cannot place bookings/i);
  assert.match(tempMsgBooking, /Pending store verification/);
});

test('filterUserManagementUsers supports searching by name, Gmail, mobile, reason, UID and filtering by active vs blocked status', () => {
  const nowMs = 1_800_000_000_000;
  const users: UserProfile[] = [
    {
      uid: 'uid_muskan',
      fullName: 'Muskan Sharma',
      email: 'muskan@gmail.com',
      phoneNumber: '9876543210',
      role: 'customer',
    },
    {
      uid: 'uid_rohit',
      fullName: 'Rohit Verma',
      email: 'rohit.verma@gmail.com',
      phoneNumber: '9123456789',
      role: 'customer',
    },
    {
      uid: 'uid_expired',
      fullName: 'Ananya Gupta',
      email: 'ananya@gmail.com',
      phoneNumber: '9988776655',
      role: 'customer',
    },
  ];

  const blocksByUid: Record<string, UserBlockRecord | undefined> = {
    uid_rohit: {
      uid: 'uid_rohit',
      email: 'rohit.verma@gmail.com',
      fullName: 'Rohit Verma',
      blocked: true,
      blockType: 'permanent',
      reason: 'Repeated bogus bookings',
      blockedByEmail: 'gurudevmobilestore@gmail.com',
    },
    uid_expired: {
      uid: 'uid_expired',
      email: 'ananya@gmail.com',
      fullName: 'Ananya Gupta',
      blocked: true,
      blockType: 'temporary',
      reason: 'Short cooldown',
      blockedByEmail: 'gurudevmobilestore@gmail.com',
      blockExpiresAtMs: nowMs - 10_000,
    },
  };

  assert.equal(filterUserManagementUsers(users, blocksByUid, { statusFilter: 'all', nowMs }).length, 3);
  assert.deepEqual(
    filterUserManagementUsers(users, blocksByUid, { statusFilter: 'blocked', nowMs }).map((u) => u.uid),
    ['uid_rohit']
  );
  assert.deepEqual(
    filterUserManagementUsers(users, blocksByUid, { statusFilter: 'active', nowMs }).map((u) => u.uid),
    ['uid_muskan', 'uid_expired']
  );
  assert.deepEqual(
    filterUserManagementUsers(users, blocksByUid, { searchQuery: '9876543210', nowMs }).map((u) => u.uid),
    ['uid_muskan']
  );
  assert.deepEqual(
    filterUserManagementUsers(users, blocksByUid, { searchQuery: 'bogus', nowMs }).map((u) => u.uid),
    ['uid_rohit']
  );
  assert.deepEqual(
    filterUserManagementUsers(users, blocksByUid, { searchQuery: 'ananya@gmail.com', nowMs }).map((u) => u.uid),
    ['uid_expired']
  );
});

test('normalizeEmailToDeletedAccountId deterministically encodes Gmails cleanly without collisions', () => {
  const keyLower = normalizeEmailToDeletedAccountId('muskanyt7809@gmail.com');
  const keyMixed = normalizeEmailToDeletedAccountId('  MuskanYT7809@Gmail.COM  ');
  assert.equal(keyLower, keyMixed);
  assert.equal(keyLower, 'muskanyt7809_agmail_dcom');
  assert.match(keyLower, /^[a-z0-9_-]{3,256}$/);

  const withDot = normalizeEmailToDeletedAccountId('rohit.verma+1@gmail.com');
  const withUnderscore = normalizeEmailToDeletedAccountId('rohit_dverma_p1@gmail.com');
  assert.notEqual(withDot, withUnderscore);
  assert.match(withDot, /^[a-z0-9_-]{3,256}$/);
  assert.match(withUnderscore, /^[a-z0-9_-]{3,256}$/);
  assert.equal(normalizeEmailToDeletedAccountId('   '), '');
});

test('formatDeletedAccountMessage generates clear permanent deletion notice for rejected re-login', () => {
  const withEmail = formatDeletedAccountMessage('MuskanYT7809@Gmail.com');
  assert.match(withEmail, /muskanyt7809@gmail\.com/i);
  assert.match(withEmail, /permanently deleted/i);
  assert.match(withEmail, /different Gmail account/i);

  const withoutEmail = formatDeletedAccountMessage('');
  assert.match(withoutEmail, /permanently deleted/i);
});

test('sanitizeArchivedBookingSnapshot strips huge data URLs and resolves safe images on restore', () => {
  const sanitized = sanitizeArchivedBookingSnapshot(
    {
      id: 'bk_arch_1',
      phoneId: 'iphone-16-pro',
      phoneName: 'iPhone 16 Pro',
      phonePrice: 119900,
      phoneImageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD',
      phoneBrand: 'Apple',
      customerName: 'Muskan',
      mobileNumber: '9876543210',
      bookingDate: '2026-12-01',
      bookingTime: '02:00 PM',
      status: 'Confirm Booking',
    },
    'bk_arch_1',
    1_800_000_000_000,
    1_800_000_050_000
  );

  assert.equal(sanitized.id, 'bk_arch_1');
  assert.equal(sanitized.phoneImageUrl, '');
  assert.equal(sanitized.status, 'Confirm Booking');

  // Resolves matching catalog phone image when archived imageUrl was stripped
  assert.equal(
    resolveRestoredBookingImageUrl(
      sanitized.phoneImageUrl,
      sanitized.phoneId,
      sanitized.phoneName,
      samplePhones
    ),
    '/src/assets/images/phone_iphone_16_pro_1795585104988.jpg'
  );

  // Falls back safely if catalog phone was deleted
  assert.equal(
    resolveRestoredBookingImageUrl('', 'missing-id', 'Unknown Phone', samplePhones),
    DEFAULT_RESTORED_BOOKING_IMAGE
  );
});

test('filterDeletedUserArchives and formatDeletedAccountDate filter deleted accounts by Gmail, name, mobile, and date', () => {
  const archives: DeletedUserArchive[] = [
    {
      id: 'muskanyt7809_agmail_dcom',
      email: 'muskanyt7809@gmail.com',
      deletedUid: 'uid_muskan',
      fullName: 'Muskan',
      phoneNumber: '9876543210',
      originalCreatedAtMs: 1_799_000_000_000,
      deletedAtMs: 1_800_000_000_000,
      bookingCount: 2,
      archivedBookings: [],
    },
    {
      id: 'rohit_agmail_dcom',
      email: 'rohit@gmail.com',
      deletedUid: 'uid_rohit',
      fullName: 'Rohit Verma',
      phoneNumber: '9123456789',
      originalCreatedAtMs: 1_799_500_000_000,
      deletedAtMs: 1_800_500_000_000,
      bookingCount: 0,
      archivedBookings: [],
    },
  ];

  assert.equal(formatDeletedAccountDate(undefined), 'Recently deleted');
  assert.notEqual(formatDeletedAccountDate(1_800_000_000_000), 'Recently deleted');

  assert.equal(filterDeletedUserArchives(archives, '').length, 2);
  assert.deepEqual(
    filterDeletedUserArchives(archives, 'muskanyt7809').map((a) => a.id),
    ['muskanyt7809_agmail_dcom']
  );
  assert.deepEqual(
    filterDeletedUserArchives(archives, 'Rohit').map((a) => a.id),
    ['rohit_agmail_dcom']
  );
  assert.deepEqual(
    filterDeletedUserArchives(archives, '91234').map((a) => a.id),
    ['rohit_agmail_dcom']
  );
});

test('generateBookingAttemptId creates unique Firestore-safe idempotent booking IDs', () => {
  const idA = generateBookingAttemptId(1_800_000_000_000);
  const idB = generateBookingAttemptId(1_800_000_000_000);
  assert.match(idA, /^bk_\d+_[a-z0-9]{6}$/);
  assert.match(idB, /^bk_\d+_[a-z0-9]{6}$/);
  assert.notEqual(idA, idB);
});

test('duplicate booking fingerprint protection blocks identical re-submissions within 15s and allows distinct bookings', () => {
  clearBookingFingerprintsForTesting();
  const t0 = 1_800_000_000_000;

  const fpA = buildBookingSubmissionFingerprint('uid_cust_1', 'iphone-16-pro', {
    mobileNumber: '+91 98765-43210',
    bookingDate: '2026-12-10',
    bookingTime: '02:00 PM',
  });
  const fpASameFormattedDifferently = buildBookingSubmissionFingerprint('uid_cust_1', 'IPHONE-16-PRO', {
    mobileNumber: '9876543210',
    bookingDate: '2026-12-10',
    bookingTime: '02:00 pm',
  });
  const fpA10 = buildBookingSubmissionFingerprint('uid_cust_1', 'iphone-16-pro', {
    mobileNumber: '98765 43210',
    bookingDate: '2026-12-10',
    bookingTime: '02:00 PM',
  });
  assert.equal(fpA10, fpASameFormattedDifferently);
  assert.notEqual(fpA, fpA10);

  // Initially not a duplicate
  assert.equal(checkDuplicateBookingFingerprint(fpA10, t0).isDuplicate, false);

  // Record booking confirmation
  recordBookingFingerprint(fpA10, 'bk_123456', t0);

  // Immediate re-submission inside 15s window is blocked
  const dupCheck = checkDuplicateBookingFingerprint(fpA10, t0 + 4_000);
  assert.equal(dupCheck.isDuplicate, true);
  assert.equal(dupCheck.bookingId, 'bk_123456');
  assert.equal(dupCheck.retryAfterMs, DUPLICATE_BOOKING_WINDOW_MS - 4_000);

  // Different time slot or phone is NOT blocked
  const fpDifferentSlot = buildBookingSubmissionFingerprint('uid_cust_1', 'iphone-16-pro', {
    mobileNumber: '9876543210',
    bookingDate: '2026-12-10',
    bookingTime: '04:00 PM',
  });
  assert.equal(checkDuplicateBookingFingerprint(fpDifferentSlot, t0 + 4_000).isDuplicate, false);

  // After 15s window expires, same fingerprint is allowed again
  assert.equal(
    checkDuplicateBookingFingerprint(fpA10, t0 + DUPLICATE_BOOKING_WINDOW_MS + 1).isDuplicate,
    false
  );

  clearBookingFingerprintsForTesting();
});

test('computeServerBookingRateLimitPlan handles slight negative mobile clock skew safely without permission-denied failure', () => {
  const serverTs = 1_800_000_000_000;
  // Mobile device clock is 5 seconds behind Firestore server time
  const skewedPlan = computeServerBookingRateLimitPlan(
    {
      lastBookingAtMs: serverTs,
      windowStartAtMs: serverTs,
      countInWindow: 1,
    },
    serverTs - 5_000
  );
  assert.equal(skewedPlan.allowed, false);
  if (!skewedPlan.allowed) {
    assert.match(skewedPlan.reason, /wait/i);
  }
});

test('sanitizeUiErrorMessage returns friendly network messages for offline, timeout, and deadline-exceeded errors', () => {
  assert.match(
    sanitizeUiErrorMessage('FirebaseError: deadline-exceeded while committing booking', true),
    /internet|connection|slow/i
  );
  assert.match(
    sanitizeUiErrorMessage('Request timed out on slow mobile network', true),
    /internet|connection|slow/i
  );
  assert.match(
    sanitizeUiErrorMessage('No internet connection detected', true),
    /internet|connection/i
  );
  assert.equal(
    sanitizeUiErrorMessage(CUSTOMER_ALREADY_LOGIN_MESSAGE, true),
    'Already Login'
  );
  assert.equal(
    sanitizeUiErrorMessage(ADMIN_ALREADY_LOGIN_MESSAGE, true),
    'Already Login – Maximum 4 Devices Allowed'
  );
});

test('Admin Login (gurudevmobilestore@gmail.com) allows up to 4 independent active devices, blocks 5th with Already Login – Maximum 4 Devices Allowed, frees slot on logout, and allows re-login', () => {
  assert.equal(ADMIN_MAX_ACTIVE_DEVICES, 4);
  assert.equal(ADMIN_ALREADY_LOGIN_MESSAGE, 'Already Login – Maximum 4 Devices Allowed');

  const d1 = generateAdminDeviceId(1_800_000_001_000);
  const d2 = generateAdminDeviceId(1_800_000_002_000);
  const d3 = generateAdminDeviceId(1_800_000_003_000);
  const d4 = generateAdminDeviceId(1_800_000_004_000);
  const d5 = generateAdminDeviceId(1_800_000_005_000);
  const d6 = generateAdminDeviceId(1_800_000_006_000);

  for (const id of [d1, d2, d3, d4, d5, d6]) {
    assert.equal(isValidAdminDeviceId(id), true);
  }

  // Persistent per-device ID remains stable across reloads
  setAdminDeviceIdForTesting(null);
  assert.equal(getStoredAdminDeviceId(), null);
  const persisted = getOrCreateAdminDeviceId();
  assert.equal(isValidAdminDeviceId(persisted), true);
  assert.equal(getOrCreateAdminDeviceId(), persisted);
  setAdminDeviceIdForTesting(null);

  // 1. 4 distinct devices log in sequentially -> all 4 allowed and active independently
  let activeDevices: string[] = [];

  const r1 = evaluateAdminDeviceLogin(activeDevices, d1);
  assert.equal(r1.allowed, true);
  assert.equal(r1.alreadyActive, false);
  activeDevices = r1.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1]);

  const r2 = evaluateAdminDeviceLogin(activeDevices, d2);
  assert.equal(r2.allowed, true);
  activeDevices = r2.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1, d2]);

  const r3 = evaluateAdminDeviceLogin(activeDevices, d3);
  assert.equal(r3.allowed, true);
  activeDevices = r3.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1, d2, d3]);

  const r4 = evaluateAdminDeviceLogin(activeDevices, d4);
  assert.equal(r4.allowed, true);
  activeDevices = r4.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1, d2, d3, d4]);
  assert.equal(activeDevices.length, 4);

  // 2. Refresh / re-check on existing active device (Device 2) stays in its slot without kicking anyone out
  const r2Reload = evaluateAdminDeviceLogin(activeDevices, d2);
  assert.equal(r2Reload.allowed, true);
  assert.equal(r2Reload.alreadyActive, true);
  assert.deepEqual(r2Reload.nextActiveDeviceIds, [d1, d2, d3, d4]);

  // 3. 5th device login is blocked with exact message and existing 4 sessions remain completely intact
  const r5Blocked = evaluateAdminDeviceLogin(activeDevices, d5);
  assert.equal(r5Blocked.allowed, false);
  if (!r5Blocked.allowed) {
    assert.equal(r5Blocked.message, 'Already Login – Maximum 4 Devices Allowed');
  }
  assert.deepEqual(r5Blocked.nextActiveDeviceIds, [d1, d2, d3, d4]);
  assert.deepEqual(activeDevices, [d1, d2, d3, d4]);

  // 4. Logout from Device 2 frees ONLY Device 2's slot; Devices 1, 3, and 4 stay active & unaffected
  const logoutD2 = evaluateAdminDeviceLogout(activeDevices, d2);
  assert.equal(logoutD2.changed, true);
  assert.equal(logoutD2.activeCount, 3);
  activeDevices = logoutD2.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1, d3, d4]);

  // 5. Device 5 can now log in into the freed slot
  const r5Allowed = evaluateAdminDeviceLogin(activeDevices, d5);
  assert.equal(r5Allowed.allowed, true);
  assert.equal(r5Allowed.alreadyActive, false);
  activeDevices = r5Allowed.nextActiveDeviceIds;
  assert.deepEqual(activeDevices, [d1, d3, d4, d5]);
  assert.equal(activeDevices.length, 4);

  // 6. 6th device is now blocked while Devices 1, 3, 4, 5 stay active
  const r6Blocked = evaluateAdminDeviceLogin(activeDevices, d6);
  assert.equal(r6Blocked.allowed, false);
  if (!r6Blocked.allowed) {
    assert.equal(r6Blocked.message, 'Already Login – Maximum 4 Devices Allowed');
  }
  assert.deepEqual(r6Blocked.nextActiveDeviceIds, [d1, d3, d4, d5]);
});

test('Concurrent Admin logins under atomic transaction serialization never exceed 4 active devices', () => {
  // Simulate Firestore optimistic transaction serialization when Device 4 and Device 5 race on 3 active devices
  let serverActiveDevices = ['dev_slot_0001', 'dev_slot_0002', 'dev_slot_0003'];

  const runAtomicAdminLogin = (deviceId: string) => {
    const decision = evaluateAdminDeviceLogin(serverActiveDevices, deviceId);
    if (!decision.allowed) {
      return { ok: false as const, error: 'message' in decision ? decision.message : '' };
    }
    serverActiveDevices = decision.nextActiveDeviceIds;
    return { ok: true as const };
  };

  // Race: Device 4 and Device 5 both attempt login simultaneously; server serializes transactions
  const attempt4 = runAtomicAdminLogin('dev_slot_0004');
  const attempt5 = runAtomicAdminLogin('dev_slot_0005');

  assert.equal(attempt4.ok, true);
  assert.equal(attempt5.ok, false);
  if (!attempt5.ok) {
    assert.equal(attempt5.error, 'Already Login – Maximum 4 Devices Allowed');
  }
  assert.equal(serverActiveDevices.length, 4);
  assert.deepEqual(serverActiveDevices, [
    'dev_slot_0001',
    'dev_slot_0002',
    'dev_slot_0003',
    'dev_slot_0004',
  ]);
});

test('Firebase backend Customer Device Binding strictly binds 1 device to 1 customer Gmail, allows repeat login with same Gmail, blocks 2nd Gmail with Already Login, and stays separate from Admin', () => {
  // Persistent customer device ID stays stable across sessions
  setCustomerDeviceIdForTesting(null);
  assert.equal(getStoredCustomerDeviceId(), null);
  const custDevId = getOrCreateCustomerDeviceId();
  assert.equal(isValidAdminDeviceId(custDevId), true);
  assert.equal(getOrCreateCustomerDeviceId(), custDevId);
  assert.equal(isValidAdminDeviceId(generateCustomerDeviceId(1_800_000_009_000)), true);
  setCustomerDeviceIdForTesting(null);

  // 1. First customer Gmail binds to unbound device
  const firstBind = evaluateCustomerDeviceBinding(null, 'CustomerA@gmail.com');
  assert.deepEqual(firstBind, {
    allowed: true,
    mode: 'create',
    boundEmail: 'customera@gmail.com',
  });

  // 2. Same bound customer Gmail logs back in repeatedly -> allowed
  const repeatLogin = evaluateCustomerDeviceBinding('customera@gmail.com', 'CUSTOMERA@gmail.com');
  assert.deepEqual(repeatLogin, {
    allowed: true,
    mode: 'reuse',
    boundEmail: 'customera@gmail.com',
  });

  // 3. Second customer Gmail on the same bound device -> blocked with exact "Already Login"
  const secondCustomerBlocked = evaluateCustomerDeviceBinding(
    'customera@gmail.com',
    'customerb@gmail.com'
  );
  assert.deepEqual(secondCustomerBlocked, {
    allowed: false,
    boundEmail: 'customera@gmail.com',
    message: 'Already Login',
  });

  // 4. Admin Gmail (gurudevmobilestore@gmail.com) is completely separate and bypasses customer binding
  const adminSeparate = evaluateCustomerDeviceBinding(
    'customera@gmail.com',
    PRIMARY_STORE_ADMIN_EMAIL
  );
  assert.deepEqual(adminSeparate, {
    allowed: true,
    mode: 'admin-bypass',
  });
});

test('resolveBookingColor validates customer selected color against catalog colors and falls back safely', () => {
  assert.equal(
    resolveBookingColor('Blue Titanium, Black Titanium, Natural Titanium', 'black titanium'),
    'Black Titanium'
  );
  // Unknown/injected color falls back to first catalog color
  assert.equal(
    resolveBookingColor('Blue Titanium, Black Titanium', 'Fake Rainbow'),
    'Blue Titanium'
  );
  // Single color catalog phone selects its color automatically
  assert.equal(resolveBookingColor('Desert Titanium', ''), 'Desert Titanium');
  // Empty color string stays empty
  assert.equal(resolveBookingColor('', ''), '');

  // Different selected colors generate distinct duplicate-detection fingerprints
  const fpBlue = buildBookingSubmissionFingerprint('u1', 'iphone-16-pro', {
    mobileNumber: '9876543210',
    bookingDate: '2026-12-10',
    bookingTime: '11:00 AM',
    selectedColor: 'Blue Titanium',
  });
  const fpBlack = buildBookingSubmissionFingerprint('u1', 'iphone-16-pro', {
    mobileNumber: '9876543210',
    bookingDate: '2026-12-10',
    bookingTime: '11:00 AM',
    selectedColor: 'Black Titanium',
  });
  assert.notEqual(fpBlue, fpBlack);
});

test('pathToActiveView and activeViewToPath support Netlify direct URLs, aliases, and safe fallback', () => {
  assert.equal(pathToActiveView('/'), 'home');
  assert.equal(pathToActiveView('/phones'), 'phones');
  assert.equal(pathToActiveView('/phones/'), 'phones');
  assert.equal(pathToActiveView('/bookings'), 'bookings');
  assert.equal(pathToActiveView('/my-bookings'), 'bookings');
  assert.equal(pathToActiveView('/about'), 'about');
  assert.equal(pathToActiveView('/contact'), 'contact');
  assert.equal(pathToActiveView('/privacy'), 'privacy');
  assert.equal(pathToActiveView('/privacy-policy'), 'privacy');
  assert.equal(pathToActiveView('/terms'), 'terms');
  assert.equal(pathToActiveView('/terms-and-conditions'), 'terms');
  assert.equal(pathToActiveView('/admin'), 'admin');
  assert.equal(pathToActiveView('/unknown-page'), 'home');

  assert.equal(activeViewToPath('home'), '/');
  assert.equal(activeViewToPath('phones'), '/phones');
  assert.equal(activeViewToPath('bookings'), '/bookings');
  assert.equal(activeViewToPath('about'), '/about');
  assert.equal(activeViewToPath('contact'), '/contact');
  assert.equal(activeViewToPath('privacy'), '/privacy');
  assert.equal(activeViewToPath('terms'), '/terms');
  assert.equal(activeViewToPath('admin'), '/admin');
});

test('resolveOptimizedDisplayImageUrl upgrades bundled local PNG/JPG URLs to WebP and provides responsive banner srcSet', () => {
  assert.equal(
    resolveOptimizedDisplayImageUrl('/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.png'),
    '/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.webp'
  );
  assert.equal(
    resolveOptimizedDisplayImageUrl('/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.png'),
    '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp'
  );
  assert.equal(
    resolveOptimizedDisplayImageUrl('/src/assets/images/phone_iphone_16_pro_1795585104988.jpg'),
    '/src/assets/images/phone_iphone_16_pro_1795585104988.webp'
  );
  // External HTTPS URLs stay intact; unsafe protocols stay blocked
  assert.equal(
    resolveOptimizedDisplayImageUrl('https://cdn.example.com/phone.webp'),
    'https://cdn.example.com/phone.webp'
  );
  assert.equal(resolveOptimizedDisplayImageUrl('javascript:alert(1)'), '');

  const bannerSrcSet = resolveResponsiveBannerSrcSet(
    '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.png'
  );
  assert.match(bannerSrcSet || '', /640w/);
  assert.match(bannerSrcSet || '', /1280w/);
  assert.equal(
    resolveResponsiveBannerSrcSet('https://cdn.example.com/custom-banner.webp'),
    undefined
  );
});

test('sortStorefrontPhones keeps Samsung, Vivo, OPPO, Redmi, iPhone, Realme, and iQOO together without pushing iQOO to the bottom', () => {
  const baseSpecs = {
    display: '6.7" AMOLED',
    processor: 'Snapdragon',
    ramStorage: '8GB · 256GB',
    camera: '50MP',
    battery: '5000mAh',
    os: 'Android 15',
    color: 'Black',
  };
  const multiBrandPhones: Phone[] = [
    {
      id: 'samsung-s26',
      name: 'Samsung Galaxy S26 Ultra',
      brand: 'Samsung',
      price: 130999,
      imageUrl: 'https://cdn.example.com/s26.webp',
      status: 'Available',
      published: true,
      featured: true,
      specs: baseSpecs,
      createdAtMs: 5000,
    },
    {
      id: 'vivo-x200',
      name: 'Vivo X200 Pro',
      brand: 'vivo',
      price: 89999,
      imageUrl: 'https://cdn.example.com/vivo.webp',
      status: 'Available',
      published: true,
      featured: true,
      specs: baseSpecs,
      createdAtMs: 4000,
    },
    {
      id: 'iqoo-neo-10r',
      name: 'iQOO NEO 10R',
      brand: 'iQOO',
      price: 31000,
      imageUrl: 'https://cdn.example.com/iqoo.jpg',
      status: 'Available',
      published: true,
      featured: false,
      specs: baseSpecs,
      createdAtMs: 1000,
    },
    {
      id: 'redmi-note-17',
      name: 'REDMI Note 17 5G',
      brand: 'Redmi',
      price: 30999,
      imageUrl: 'https://cdn.example.com/redmi.webp',
      status: 'Available',
      published: true,
      featured: false,
      specs: baseSpecs,
      createdAtMs: 3000,
    },
    {
      id: 'oppo-find-x9s',
      name: 'OPPO Find X9s 5G',
      brand: 'OPPO',
      price: 84999,
      imageUrl: 'https://cdn.example.com/oppo.webp',
      status: 'Available',
      published: true,
      featured: true,
      specs: baseSpecs,
      createdAtMs: 2500,
    },
    {
      id: 'iphone-16-pro',
      name: 'iPhone 16 Pro',
      brand: 'Apple',
      price: 119900,
      imageUrl: 'https://cdn.example.com/iphone.webp',
      status: 'Available',
      published: true,
      featured: true,
      specs: baseSpecs,
      createdAtMs: 6000,
    },
    {
      id: 'realme-gt-7',
      name: 'Realme GT 7 Pro',
      brand: 'realme',
      price: 54999,
      imageUrl: 'https://cdn.example.com/realme.webp',
      status: 'Available',
      published: true,
      featured: false,
      specs: baseSpecs,
      createdAtMs: 2000,
    },
  ];

  const sorted = sortStorefrontPhones(multiBrandPhones);
  assert.deepEqual(
    sorted.map((p) => p.name),
    [
      'iPhone 16 Pro',
      'iQOO NEO 10R',
      'OPPO Find X9s 5G',
      'Realme GT 7 Pro',
      'REDMI Note 17 5G',
      'Samsung Galaxy S26 Ultra',
      'Vivo X200 Pro',
    ]
  );

  // Case-insensitive and whitespace-safe brand matching & deduplication
  assert.equal(matchesPhoneBrand(' iQOO ', 'iqoo'), true);
  assert.equal(matchesPhoneBrand('OPPO', 'Oppo'), true);
  assert.equal(matchesPhoneBrand('iPhone', 'Apple'), true);
  assert.equal(matchesPhoneBrand('iQOO', 'All'), true);
  assert.equal(matchesPhoneBrand('iQOO', 'Samsung'), false);

  assert.deepEqual(
    dedupeBrandNames(['OPPO', 'Oppo', ' iQOO ', 'iqoo', 'Samsung', 'Redmi']),
    ['iQOO', 'OPPO', 'Redmi', 'Samsung']
  );

  const iqooFiltered = filterPhones(multiBrandPhones, { brand: ' iqoo ', onlyPublished: true });
  assert.deepEqual(iqooFiltered.map((p) => p.id), ['iqoo-neo-10r']);
});

