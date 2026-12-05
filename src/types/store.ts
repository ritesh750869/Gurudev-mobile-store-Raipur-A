export type PhoneAvailability = 'Available' | 'Out of Stock';

export type BookingStatus = 'Pending' | 'Confirm Booking' | 'Out of Stock' | 'Rejected' | 'Cancelled';

export type UserRole = 'customer' | 'admin';

export interface PhoneSpecs {
  display: string;
  processor: string;
  ramStorage: string;
  camera: string;
  frontCamera?: string;
  battery: string;
  network?: string;
  os: string;
  color: string;
  fingerprintSensor?: string;
  waterDustResistance?: string;
  otherFeatures?: string;
}

export interface Phone {
  id: string;
  name: string;
  brand: string;
  price: number;
  imageUrl: string;
  status: PhoneAvailability;
  published: boolean;
  featured: boolean;
  specs: PhoneSpecs;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  brandTag: string;
  targetBrand: string;
  imageUrl: string;
  active: boolean;
  sortOrder: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface BannerFormInput {
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  brandTag: string;
  targetBrand: string;
  imageUrl: string;
  active: boolean;
  sortOrder: string;
}

export interface Booking {
  id: string;
  userId: string;
  phoneId: string;
  phoneName: string;
  phonePrice: number;
  phoneImageUrl: string;
  phoneBrand?: string;
  phoneRamStorage?: string;
  phoneColor?: string;
  customerName: string;
  mobileNumber: string;
  bookingDate: string;
  bookingTime: string;
  status: BookingStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: UserRole;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type UserBlockType = 'temporary' | 'permanent';

export interface UserBlockRecord {
  uid: string;
  email: string;
  fullName: string;
  blocked: boolean;
  blockType: UserBlockType;
  reason: string;
  blockedByEmail: string;
  blockedAtMs?: number;
  blockExpiresAtMs?: number;
  updatedAtMs?: number;
}

export interface UserBlockFormInput {
  blockType: UserBlockType;
  reason: string;
  durationHours?: string;
}

export interface DeletedAccountRecord {
  id: string;
  email: string;
  deletedUid: string;
  deletedAtMs?: number;
  permanentlyPurged?: boolean;
}

export interface ArchivedBookingSnapshot {
  id: string;
  phoneId: string;
  phoneName: string;
  phonePrice: number;
  phoneImageUrl: string;
  phoneBrand?: string;
  phoneRamStorage?: string;
  phoneColor?: string;
  customerName: string;
  mobileNumber: string;
  bookingDate: string;
  bookingTime: string;
  status: BookingStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface DeletedUserArchive {
  id: string;
  email: string;
  deletedUid: string;
  fullName: string;
  phoneNumber: string;
  originalCreatedAtMs: number;
  deletedAtMs?: number;
  bookingCount: number;
  archivedBookings: ArchivedBookingSnapshot[];
}

export interface RestoredAccountClaim {
  id: string;
  email: string;
  previousUid: string;
  fullName: string;
  phoneNumber: string;
  restoredBookingIds: string[];
  restoredByEmail: string;
  restoredAtMs?: number;
}

export interface BookingFormInput {
  customerName: string;
  mobileNumber: string;
  bookingDate: string;
  bookingTime: string;
  selectedColor?: string;
}

export interface PhoneFormInput {
  name: string;
  brand: string;
  price: string;
  imageUrl: string;
  status: PhoneAvailability;
  published: boolean;
  featured: boolean;
  specs: PhoneSpecs;
}

export interface PhoneBrand {
  id: string;
  name: string;
  mark: string;
  accentColor: string;
  colors: string;
  active: boolean;
  sortOrder: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface PhoneBrandFormInput {
  name: string;
  mark: string;
  accentColor: string;
  colors: string;
  sortOrder: string;
}

