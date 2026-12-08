import React, { useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  AlertCircle,
  Ban,
  Calendar,
  CalendarCheck,
  Check,
  Clock,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Package,
  Phone as PhoneIcon,
  PlusCircle,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Smartphone,
  Tag,
  Trash2,
  Unlock,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type {
  Banner,
  BannerFormInput,
  Booking,
  BookingStatus,
  DeletedUserArchive,
  Phone,
  PhoneBrand,
  PhoneFormInput,
  UserBlockFormInput,
  UserBlockRecord,
  UserBlockType,
  UserProfile,
} from '../types/store';
import {
  computeAdminMetrics,
  computeTemporaryBlockExpiryMs,
  filterCustomerUsers,
  filterDeletedUserArchives,
  filterUserManagementUsers,
  formatDeletedAccountDate,
  formatDisplayDate,
  formatINR,
  formatReadableBookingDate,
  formatUserBlockExpiry,
  isUserCurrentlyBlocked,
  matchesBookingSearch,
  normalizeBookingStatus,
  parseColorList,
  resolveBookingDetails,
  slugifyPhoneId,
  validateBannerInput,
  validatePhoneBrandInput,
  validatePhoneInput,
  validateUserBlockInput,
} from '../utils/bookingLogic';
import { DEFAULT_PHONE_BRANDS } from '../data/defaultBanners';
import { DEFAULT_PHONES } from '../data/defaultPhones';
import {
  ADMIN_EMAIL,
  LEGACY_ADMIN_EMAIL,
  formatFirestoreUiError,
} from '../services/firebase';
import { processUploadedPhoneImageFile } from '../utils/imageBackground';
import {
  resolveOptimizedDisplayImageUrl,
  validateUploadedImageFile,
} from '../utils/security';
import { PhoneStudioImage } from './PhoneStudioImage';

type AdminTab =
  | 'dashboard'
  | 'add-phone'
  | 'manage-phones'
  | 'manage-phone-names'
  | 'manage-banners'
  | 'manage-bookings'
  | 'users'
  | 'deleted-users-recovery'
  | 'user-management';

interface AdminDashboardProps {
  phones: Phone[];
  phoneBrands: PhoneBrand[];
  banners: Banner[];
  bookings: Booking[];
  users: UserProfile[];
  userBlocks: UserBlockRecord[];
  deletedUserArchives: DeletedUserArchive[];
  errorMessage?: string;
  onSavePhone: (phone: Phone, isNew: boolean) => Promise<void>;
  onDeletePhone: (phoneId: string) => Promise<void>;
  onSavePhoneBrand: (brand: PhoneBrand, isNew: boolean) => Promise<void>;
  onDeletePhoneBrand: (brandId: string) => Promise<void>;
  onSeedPhoneBrands: () => Promise<number>;
  onSaveBanner: (banner: Banner, isNew: boolean) => Promise<void>;
  onDeleteBanner: (bannerId: string) => Promise<void>;
  onSeedBanners: () => Promise<number>;
  onUpdateBookingStatus: (bookingId: string, status: BookingStatus) => Promise<void>;
  onBlockUser: (user: UserProfile, input: UserBlockFormInput) => Promise<void>;
  onUnblockUser: (user: UserProfile) => Promise<void>;
  onRestoreDeletedUser: (archive: DeletedUserArchive) => Promise<void>;
  onPermanentDeleteArchivedUser: (archive: DeletedUserArchive) => Promise<void>;
  onSeedCatalog: () => Promise<number>;
  onExitAdmin: () => void;
  onLogout: () => void;
}

const emptyPhoneForm = (): PhoneFormInput => ({
  name: '',
  brand: '',
  price: '',
  imageUrl: '/src/assets/images/phone_iphone_16_pro_1795585104988.webp',
  status: 'Available',
  published: true,
  featured: false,
  specs: {
    display: '',
    processor: '',
    ramStorage: '',
    camera: '',
    frontCamera: '',
    battery: '',
    network: '',
    os: '',
    color: '',
    fingerprintSensor: '',
    waterDustResistance: '',
    otherFeatures: '',
  },
});

const emptyBannerForm = (): BannerFormInput => ({
  title: '',
  subtitle: '',
  description: '',
  ctaLabel: 'Book Now',
  brandTag: '',
  targetBrand: '',
  imageUrl: '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp',
  active: true,
  sortOrder: '0',
});

const PRESET_BANNER_IMAGES = [
  {
    label: 'iPhone 16 Pro Banner',
    url: '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp',
  },
  {
    label: 'iQOO Neo 10R 5G Banner',
    url: '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.webp',
  },
];

const PRESET_PHONE_IMAGES = [
  {
    label: 'Hero Flagship Trio',
    url: '/src/assets/images/hero_flagship_phones_1795585104989.webp',
  },
  {
    label: 'Titanium Blue Flagship',
    url: '/src/assets/images/phone_iphone_16_pro_1795585104988.webp',
  },
  {
    label: 'Graphite Black Ultra',
    url: '/src/assets/images/phone_galaxy_s24_1795585102758.webp',
  },
  {
    label: 'Obsidian Camera Bar',
    url: '/src/assets/images/phone_pixel_9_1795585105092.webp',
  },
  {
    label: 'Emerald Glass Pro',
    url: '/src/assets/images/phone_oneplus_13r_1795585106041.webp',
  },
];

async function compressImageFile(file: File): Promise<string> {
  const fileCheck = validateUploadedImageFile(file);
  if (!fileCheck.valid) {
    throw new Error(fileCheck.error || 'Invalid image file.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const webpDataUrl = canvas.toDataURL('image/webp', 0.82);
        resolve(
          webpDataUrl.startsWith('data:image/webp')
            ? webpDataUrl
            : canvas.toDataURL('image/jpeg', 0.8)
        );
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  phones,
  phoneBrands,
  banners,
  bookings,
  users,
  userBlocks,
  deletedUserArchives,
  errorMessage,
  onSavePhone,
  onDeletePhone,
  onSavePhoneBrand,
  onDeletePhoneBrand,
  onSeedPhoneBrands,
  onSaveBanner,
  onDeleteBanner,
  onSeedBanners,
  onUpdateBookingStatus,
  onBlockUser,
  onUnblockUser,
  onRestoreDeletedUser,
  onPermanentDeleteArchivedUser,
  onSeedCatalog,
  onExitAdmin,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneForm, setPhoneForm] = useState<PhoneFormInput>(emptyPhoneForm());
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [savingPhone, setSavingPhone] = useState(false);

  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [showBannerForm, setShowBannerForm] = useState(false);
  const [bannerForm, setBannerForm] = useState<BannerFormInput>(emptyBannerForm());
  const [bannerErrors, setBannerErrors] = useState<Record<string, string>>({});
  const [savingBanner, setSavingBanner] = useState(false);
  const [confirmDeleteBannerId, setConfirmDeleteBannerId] = useState<string | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'All' | BookingStatus>('All');
  const [updatingBookingId, setUpdatingBookingId] = useState<string | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [printBookingId, setPrintBookingId] = useState<string | null>(null);

  // Manage Phone Names (Phone Brands & Colors) state
  const [showBrandForm, setShowBrandForm] = useState(false);
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null);
  const [brandSearch, setBrandSearch] = useState('');
  const [brandForm, setBrandForm] = useState({
    name: '',
    mark: '',
    accentColor: '#1E3A8A',
    colorText: '',
    newColorDraft: '',
    sortOrder: '0',
  });
  const [brandFormErrors, setBrandFormErrors] = useState<Record<string, string>>({});
  const [savingBrand, setSavingBrand] = useState(false);
  const [confirmDeleteBrandId, setConfirmDeleteBrandId] = useState<string | null>(null);

  // Deleted Users Recovery state (Owner-Only)
  const [recoverySearch, setRecoverySearch] = useState('');
  const [restoreTargetArchive, setRestoreTargetArchive] = useState<DeletedUserArchive | null>(null);
  const [permanentDeleteTargetArchive, setPermanentDeleteTargetArchive] =
    useState<DeletedUserArchive | null>(null);
  const [recoveryActionLoading, setRecoveryActionLoading] = useState(false);
  const [recoveryActionError, setRecoveryActionError] = useState('');

  // User Management state
  const [userMgmtSearch, setUserMgmtSearch] = useState('');
  const [userMgmtStatusFilter, setUserMgmtStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [blockingTargetUser, setBlockingTargetUser] = useState<UserProfile | null>(null);
  const [blockTypeInput, setBlockTypeInput] = useState<UserBlockType>('temporary');
  const [blockDurationHours, setBlockDurationHours] = useState('24');
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [blockFormErrors, setBlockFormErrors] = useState<Record<string, string>>({});
  const [savingBlockAction, setSavingBlockAction] = useState(false);
  const [unblockingTargetUser, setUnblockingTargetUser] = useState<UserProfile | null>(null);
  const [historyTargetUser, setHistoryTargetUser] = useState<UserProfile | null>(null);

  const customerUsers = useMemo(
    () => filterCustomerUsers(users, ADMIN_EMAIL, LEGACY_ADMIN_EMAIL),
    [users]
  );

  const filteredDeletedArchives = useMemo(
    () => filterDeletedUserArchives(deletedUserArchives, recoverySearch),
    [deletedUserArchives, recoverySearch]
  );

  const blocksByUid = useMemo(() => {
    const map: Record<string, UserBlockRecord> = {};
    for (const block of userBlocks) {
      map[block.uid] = block;
    }
    return map;
  }, [userBlocks]);

  const bookingsByUserId = useMemo(() => {
    const map: Record<string, Booking[]> = {};
    for (const b of bookings) {
      if (!map[b.userId]) map[b.userId] = [];
      map[b.userId].push(b);
    }
    return map;
  }, [bookings]);

  const userManagementCounts = useMemo(() => {
    let blockedCount = 0;
    for (const u of customerUsers) {
      if (isUserCurrentlyBlocked(blocksByUid[u.uid])) {
        blockedCount += 1;
      }
    }
    return {
      all: customerUsers.length,
      blocked: blockedCount,
      active: Math.max(0, customerUsers.length - blockedCount),
    };
  }, [customerUsers, blocksByUid]);

  const filteredManagedUsers = useMemo(
    () =>
      filterUserManagementUsers(customerUsers, blocksByUid, {
        searchQuery: userMgmtSearch,
        statusFilter: userMgmtStatusFilter,
      }),
    [customerUsers, blocksByUid, userMgmtSearch, userMgmtStatusFilter]
  );

  const catalogLookupPhones = useMemo(() => {
    const merged = [...phones];
    const seenIds = new Set(merged.map((p) => p.id));
    for (const defPhone of DEFAULT_PHONES) {
      if (!seenIds.has(defPhone.id)) {
        merged.push(defPhone);
      }
    }
    return merged;
  }, [phones]);

  const metrics = useMemo(
    () =>
      computeAdminMetrics(phones, bookings, customerUsers, {
        adminEmail: ADMIN_EMAIL,
        legacyAdminEmail: LEGACY_ADMIN_EMAIL,
      }),
    [phones, bookings, customerUsers]
  );

  const isBookingSearchActive = bookingSearch.trim().length > 0;

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim();
    return bookings.filter((b) => {
      if (bookingStatusFilter !== 'All' && b.status !== bookingStatusFilter) {
        return false;
      }
      if (!q) return true;
      const details = resolveBookingDetails(b, catalogLookupPhones, customerUsers);
      return matchesBookingSearch(b, details, q);
    });
  }, [bookings, bookingSearch, bookingStatusFilter, catalogLookupPhones, customerUsers]);

  const selectedBookingDetails = useMemo(() => {
    if (!selectedBookingId) return null;
    const found = bookings.find((b) => b.id === selectedBookingId);
    if (!found) return null;
    return resolveBookingDetails(found, catalogLookupPhones, customerUsers);
  }, [selectedBookingId, bookings, catalogLookupPhones, customerUsers]);

  const printBookingDetails = useMemo(() => {
    if (!printBookingId) return null;
    const found = bookings.find((b) => b.id === printBookingId);
    if (!found) return null;
    return resolveBookingDetails(found, catalogLookupPhones, customerUsers);
  }, [printBookingId, bookings, catalogLookupPhones, customerUsers]);

  const handlePrintBookingDetails = (bookingId: string) => {
    flushSync(() => {
      setPrintBookingId(bookingId);
    });
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    document.body.classList.add('gurudev-printing');
    const cleanup = () => {
      document.body.classList.remove('gurudev-printing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const startAddPhone = () => {
    setEditingPhoneId(null);
    setPhoneForm(emptyPhoneForm());
    setFormErrors({});
    setFeedbackBanner(null);
    setActiveTab('add-phone');
  };

  const startEditPhone = (phone: Phone) => {
    setEditingPhoneId(phone.id);
    setPhoneForm({
      name: phone.name,
      brand: phone.brand,
      price: String(phone.price),
      imageUrl: phone.imageUrl,
      status: phone.status,
      published: phone.published,
      featured: phone.featured,
      specs: {
        display: phone.specs.display || '',
        processor: phone.specs.processor || '',
        ramStorage: phone.specs.ramStorage || '',
        camera: phone.specs.camera || '',
        frontCamera: phone.specs.frontCamera || '',
        battery: phone.specs.battery || '',
        network: phone.specs.network || '',
        os: phone.specs.os || '',
        color: phone.specs.color || '',
        fingerprintSensor: phone.specs.fingerprintSensor || '',
        waterDustResistance: phone.specs.waterDustResistance || '',
        otherFeatures: phone.specs.otherFeatures || '',
      },
    });
    setFormErrors({});
    setFeedbackBanner(null);
    setActiveTab('add-phone');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileCheck = validateUploadedImageFile(file);
    if (!fileCheck.valid) {
      setFormErrors((prev) => ({
        ...prev,
        imageUrl: fileCheck.error || 'Only JPEG, PNG, and WebP files under 5 MB are allowed.',
      }));
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await processUploadedPhoneImageFile(file);
      if (dataUrl.length > 290000) {
        setFormErrors((prev) => ({
          ...prev,
          imageUrl: 'Compressed image is still too large. Choose a smaller photo.',
        }));
        return;
      }
      setPhoneForm((prev) => ({ ...prev, imageUrl: dataUrl }));
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next.imageUrl;
        return next;
      });
    } catch (err) {
      setFormErrors((prev) => ({
        ...prev,
        imageUrl: err instanceof Error ? err.message : 'Upload failed.',
      }));
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackBanner(null);
    const validation = validatePhoneInput(phoneForm);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    setFormErrors({});
    setSavingPhone(true);
    try {
      const isNew = !editingPhoneId;
      const phoneId =
        editingPhoneId || `${slugifyPhoneId(phoneForm.name)}-${Date.now().toString(36)}`;
      const payload: Phone = {
        id: phoneId,
        name: phoneForm.name.trim(),
        brand: phoneForm.brand.trim(),
        price: Number(phoneForm.price),
        imageUrl: phoneForm.imageUrl.trim(),
        status: phoneForm.status,
        published: phoneForm.published,
        featured: phoneForm.featured,
        specs: {
          display: phoneForm.specs.display.trim(),
          processor: phoneForm.specs.processor.trim(),
          ramStorage: phoneForm.specs.ramStorage.trim(),
          camera: phoneForm.specs.camera.trim(),
          ...(phoneForm.specs.frontCamera?.trim()
            ? { frontCamera: phoneForm.specs.frontCamera.trim() }
            : {}),
          battery: phoneForm.specs.battery.trim(),
          ...(phoneForm.specs.network?.trim()
            ? { network: phoneForm.specs.network.trim() }
            : {}),
          os: phoneForm.specs.os.trim(),
          color: phoneForm.specs.color.trim(),
          ...(phoneForm.specs.fingerprintSensor?.trim()
            ? { fingerprintSensor: phoneForm.specs.fingerprintSensor.trim() }
            : {}),
          ...(phoneForm.specs.waterDustResistance?.trim()
            ? { waterDustResistance: phoneForm.specs.waterDustResistance.trim() }
            : {}),
          ...(phoneForm.specs.otherFeatures?.trim()
            ? { otherFeatures: phoneForm.specs.otherFeatures.trim() }
            : {}),
        },
      };
      await onSavePhone(payload, isNew);
      setFeedbackBanner({
        type: 'success',
        message: isNew
          ? `${payload.name} added to inventory.`
          : `${payload.name} updated successfully.`,
      });
      setEditingPhoneId(null);
      setPhoneForm(emptyPhoneForm());
      setActiveTab('manage-phones');
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    } finally {
      setSavingPhone(false);
    }
  };

  const handleTogglePublished = async (phone: Phone) => {
    try {
      await onSavePhone({ ...phone, published: !phone.published }, false);
      setFeedbackBanner({
        type: 'success',
        message: `${phone.name} is now ${!phone.published ? 'Published' : 'Unpublished'}.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    }
  };

  const handleToggleStock = async (phone: Phone) => {
    const nextStatus = phone.status === 'Available' ? 'Out of Stock' : 'Available';
    try {
      await onSavePhone({ ...phone, status: nextStatus }, false);
      setFeedbackBanner({
        type: 'success',
        message: `${phone.name} marked as ${nextStatus}.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    }
  };

  const startAddBanner = () => {
    setEditingBannerId(null);
    setBannerForm({
      ...emptyBannerForm(),
      sortOrder: String(banners.length),
    });
    setBannerErrors({});
    setFeedbackBanner(null);
    setShowBannerForm(true);
    setActiveTab('manage-banners');
  };

  const startEditBanner = (banner: Banner) => {
    setEditingBannerId(banner.id);
    setBannerForm({
      title: banner.title,
      subtitle: banner.subtitle,
      description: banner.description,
      ctaLabel: banner.ctaLabel,
      brandTag: banner.brandTag,
      targetBrand: banner.targetBrand,
      imageUrl: banner.imageUrl,
      active: banner.active,
      sortOrder: String(banner.sortOrder),
    });
    setBannerErrors({});
    setFeedbackBanner(null);
    setShowBannerForm(true);
    setActiveTab('manage-banners');
  };

  const handleBannerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileCheck = validateUploadedImageFile(file);
    if (!fileCheck.valid) {
      setBannerErrors((prev) => ({
        ...prev,
        imageUrl: fileCheck.error || 'Only JPEG, PNG, and WebP files under 5 MB are allowed.',
      }));
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageFile(file);
      if (dataUrl.length > 290000) {
        setBannerErrors((prev) => ({
          ...prev,
          imageUrl: 'Compressed banner image is too large. Choose a smaller photo.',
        }));
        return;
      }
      setBannerForm((prev) => ({ ...prev, imageUrl: dataUrl }));
      setBannerErrors((prev) => {
        const next = { ...prev };
        delete next.imageUrl;
        return next;
      });
    } catch (err) {
      setBannerErrors((prev) => ({
        ...prev,
        imageUrl: err instanceof Error ? err.message : 'Upload failed.',
      }));
    }
  };

  const handleBannerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackBanner(null);
    const validation = validateBannerInput(bannerForm);
    if (!validation.valid) {
      setBannerErrors(validation.errors);
      return;
    }

    setBannerErrors({});
    setSavingBanner(true);
    try {
      const isNew = !editingBannerId;
      const bannerId =
        editingBannerId ||
        `banner-${slugifyPhoneId(bannerForm.title)}-${Date.now().toString(36)}`;
      const payload: Banner = {
        id: bannerId,
        title: bannerForm.title.trim(),
        subtitle: bannerForm.subtitle.trim(),
        description: bannerForm.description.trim(),
        ctaLabel: bannerForm.ctaLabel.trim(),
        brandTag: bannerForm.brandTag.trim(),
        targetBrand: bannerForm.targetBrand.trim(),
        imageUrl: bannerForm.imageUrl.trim(),
        active: bannerForm.active,
        sortOrder: Number(bannerForm.sortOrder),
      };
      await onSaveBanner(payload, isNew);
      setFeedbackBanner({
        type: 'success',
        message: isNew
          ? `Banner "${payload.title}" added to homepage slider.`
          : `Banner "${payload.title}" updated successfully.`,
      });
      setEditingBannerId(null);
      setBannerForm(emptyBannerForm());
      setShowBannerForm(false);
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    } finally {
      setSavingBanner(false);
    }
  };

  const handleToggleBannerActive = async (banner: Banner) => {
    try {
      await onSaveBanner({ ...banner, active: !banner.active }, false);
      setFeedbackBanner({
        type: 'success',
        message: `Banner "${banner.title}" is now ${!banner.active ? 'Active' : 'Hidden'}.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    }
  };

  const handleBookingDecision = async (bookingId: string, status: BookingStatus) => {
    setUpdatingBookingId(bookingId);
    setFeedbackBanner(null);
    try {
      await onUpdateBookingStatus(bookingId, status);
      setFeedbackBanner({
        type: 'success',
        message:
          status === 'Confirm Booking'
            ? 'Booking status updated to Confirm Booking.'
            : status === 'Out of Stock'
            ? 'Booking status updated to Out of Stock.'
            : `Booking marked as ${status}.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    } finally {
      setUpdatingBookingId(null);
    }
  };

  const availableBrandsForSelect = useMemo(
    () => (phoneBrands.length > 0 ? phoneBrands : DEFAULT_PHONE_BRANDS),
    [phoneBrands]
  );

  const filteredBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    if (!q) return phoneBrands;
    return phoneBrands.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.mark.toLowerCase().includes(q) ||
        b.colors.toLowerCase().includes(q)
    );
  }, [phoneBrands, brandSearch]);

  const startAddBrand = () => {
    setEditingBrandId(null);
    setBrandForm({
      name: '',
      mark: '',
      accentColor: '#1E3A8A',
      colorText: 'Black, Silver, Blue',
      newColorDraft: '',
      sortOrder: String(phoneBrands.length),
    });
    setBrandFormErrors({});
    setFeedbackBanner(null);
    setShowBrandForm(true);
    setActiveTab('manage-phone-names');
  };

  const startEditBrand = (brand: PhoneBrand) => {
    setEditingBrandId(brand.id);
    setBrandForm({
      name: brand.name,
      mark: brand.mark,
      accentColor: brand.accentColor || '#1E3A8A',
      colorText: brand.colors,
      newColorDraft: '',
      sortOrder: String(brand.sortOrder),
    });
    setBrandFormErrors({});
    setFeedbackBanner(null);
    setShowBrandForm(true);
    setActiveTab('manage-phone-names');
  };

  const handleAppendBrandColorChip = (colorToAdd: string) => {
    const cleaned = colorToAdd.trim();
    if (!cleaned) return;
    const current = parseColorList(brandForm.colorText);
    if (!current.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      current.push(cleaned);
    }
    setBrandForm((prev) => ({
      ...prev,
      colorText: current.join(', '),
      newColorDraft: '',
    }));
  };

  const handleRemoveBrandColorChipFromForm = (colorToRemove: string) => {
    const filtered = parseColorList(brandForm.colorText).filter(
      (c) => c.toLowerCase() !== colorToRemove.toLowerCase()
    );
    setBrandForm((prev) => ({
      ...prev,
      colorText: filtered.join(', '),
    }));
  };

  const handleBrandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackBanner(null);
    const isNew = !editingBrandId;

    const combinedColors = parseColorList(
      [brandForm.colorText, brandForm.newColorDraft].filter(Boolean).join(', ')
    ).join(', ');

    const validation = validatePhoneBrandInput({
      name: brandForm.name,
      mark: brandForm.mark,
      accentColor: brandForm.accentColor,
      colorText: combinedColors,
      sortOrder: brandForm.sortOrder,
    });

    if (!validation.valid) {
      setBrandFormErrors(validation.errors);
      return;
    }

    setBrandFormErrors({});
    setSavingBrand(true);
    try {
      const existingBrand = editingBrandId
        ? phoneBrands.find((b) => b.id === editingBrandId)
        : undefined;
      const brandId =
        editingBrandId ||
        `brand-${slugifyPhoneId(brandForm.name)}-${Date.now().toString(36)}`;

      const payload: PhoneBrand = {
        id: brandId,
        name: brandForm.name.trim(),
        mark: validation.resolvedMark,
        accentColor: validation.normalizedAccent,
        colors: validation.normalizedColor,
        active: existingBrand ? existingBrand.active : true,
        sortOrder: Number(brandForm.sortOrder),
      };

      await onSavePhoneBrand(payload, isNew);
      setFeedbackBanner({
        type: 'success',
        message: isNew
          ? `Brand "${payload.name}" (${payload.colors}) added to store.`
          : `Updated "${payload.name}" (${payload.colors}).`,
      });
      setEditingBrandId(null);
      setShowBrandForm(false);
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    } finally {
      setSavingBrand(false);
    }
  };

  const handleRemoveSingleBrandColor = async (
    brand: PhoneBrand,
    colorToRemove: string
  ) => {
    const remaining = parseColorList(brand.colors).filter(
      (c) => c.toLowerCase() !== colorToRemove.toLowerCase()
    );
    if (remaining.length === 0) return;
    try {
      await onSavePhoneBrand(
        {
          ...brand,
          colors: remaining.join(', '),
        },
        false
      );
      setFeedbackBanner({
        type: 'success',
        message: `Removed color "${colorToRemove}" from ${brand.name}.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
    }
  };

  const openBlockUserModal = (user: UserProfile) => {
    const existingBlock = blocksByUid[user.uid];
    setBlockingTargetUser(user);
    setBlockTypeInput(
      existingBlock && isUserCurrentlyBlocked(existingBlock)
        ? existingBlock.blockType
        : 'temporary'
    );
    setBlockDurationHours('24');
    setBlockReasonInput(
      existingBlock && isUserCurrentlyBlocked(existingBlock) ? existingBlock.reason : ''
    );
    setBlockFormErrors({});
  };

  const handleConfirmBlockUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTargetUser || savingBlockAction) return;
    const payload: UserBlockFormInput = {
      blockType: blockTypeInput,
      reason: blockReasonInput,
      durationHours: blockTypeInput === 'temporary' ? blockDurationHours : undefined,
    };
    const validation = validateUserBlockInput(payload);
    if (!validation.valid) {
      setBlockFormErrors(validation.errors);
      return;
    }

    setBlockFormErrors({});
    setSavingBlockAction(true);
    try {
      await onBlockUser(blockingTargetUser, payload);
      setFeedbackBanner({
        type: 'success',
        message: `${blockingTargetUser.fullName} (${blockingTargetUser.email}) has been ${
          blockTypeInput === 'temporary' ? 'temporarily' : 'permanently'
        } blocked.`,
      });
      setBlockingTargetUser(null);
      setBlockReasonInput('');
    } catch (err) {
      setBlockFormErrors({
        submit: formatFirestoreUiError(err),
      });
    } finally {
      setSavingBlockAction(false);
    }
  };

  const handleConfirmUnblockUser = async () => {
    if (!unblockingTargetUser || savingBlockAction) return;
    setSavingBlockAction(true);
    try {
      await onUnblockUser(unblockingTargetUser);
      setFeedbackBanner({
        type: 'success',
        message: `${unblockingTargetUser.fullName} (${unblockingTargetUser.email}) has been unblocked and can now log in and place bookings.`,
      });
      setUnblockingTargetUser(null);
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: formatFirestoreUiError(err),
      });
      setUnblockingTargetUser(null);
    } finally {
      setSavingBlockAction(false);
    }
  };

  const handleConfirmRestoreArchive = async () => {
    if (!restoreTargetArchive || recoveryActionLoading) return;
    setRecoveryActionLoading(true);
    setRecoveryActionError('');
    try {
      await onRestoreDeletedUser(restoreTargetArchive);
      setFeedbackBanner({
        type: 'success',
        message: `${restoreTargetArchive.fullName} (${restoreTargetArchive.email}) and ${restoreTargetArchive.bookingCount} archived booking(s) have been restored.`,
      });
      setRestoreTargetArchive(null);
    } catch (err) {
      setRecoveryActionError(formatFirestoreUiError(err));
    } finally {
      setRecoveryActionLoading(false);
    }
  };

  const handleConfirmPermanentDeleteArchive = async () => {
    if (!permanentDeleteTargetArchive || recoveryActionLoading) return;
    setRecoveryActionLoading(true);
    setRecoveryActionError('');
    try {
      await onPermanentDeleteArchivedUser(permanentDeleteTargetArchive);
      setFeedbackBanner({
        type: 'success',
        message: `${permanentDeleteTargetArchive.email} has been permanently deleted from Deleted Users Recovery.`,
      });
      setPermanentDeleteTargetArchive(null);
    } catch (err) {
      setRecoveryActionError(formatFirestoreUiError(err));
    } finally {
      setRecoveryActionLoading(false);
    }
  };

  const sidebarItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'add-phone', label: editingPhoneId ? 'Edit Phone' : 'Add Phone', icon: PlusCircle },
    { id: 'manage-phones', label: 'Manage Phones', icon: Smartphone },
    { id: 'manage-phone-names', label: 'Manage Phone Names', icon: Tag },
    { id: 'manage-banners', label: 'Manage Banners', icon: ImageIcon },
    { id: 'manage-bookings', label: 'Manage Bookings', icon: CalendarCheck },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'deleted-users-recovery', label: 'Deleted Users Recovery', icon: RotateCcw },
    { id: 'user-management', label: 'User Management', icon: ShieldAlert },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
        {/* Left Navy Sidebar matching reference */}
        <aside className="lg:col-span-3 bg-[#09205E] text-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-6 border-b border-white/10">
              <Crown className="w-5 h-5 text-amber-400 shrink-0" />
              <span className="font-display font-bold text-lg tracking-tight">
                Admin Panel
              </span>
            </div>

            <nav aria-label="Admin navigation" className="mt-6 space-y-1.5">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'add-phone' && activeTab !== 'add-phone') {
                        startAddPhone();
                      } else {
                        setActiveTab(item.id);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors text-left ${
                      active
                        ? 'bg-blue-600 text-white font-semibold shadow-sm'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-6 border-t border-white/10 space-y-2 mt-6">
            <button
              type="button"
              onClick={onExitAdmin}
              className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-blue-100 hover:bg-white/10 transition-colors"
            >
              <Package className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-blue-100 hover:bg-red-500/20 hover:text-red-200 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <div className="lg:col-span-9 p-6 sm:p-8 bg-slate-50/40 overflow-x-auto">
          {errorMessage && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700 font-medium"
            >
              {errorMessage}
            </div>
          )}

          {feedbackBanner && (
            <div
              role="status"
              className={`mb-6 p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
                feedbackBanner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{feedbackBanner.message}</span>
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Admin Dashboard
                  </h1>
                  <p className="text-sm text-slate-600">
                    Real-time overview of inventory, customer bookings, and registered users
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {phones.length === 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const count = await onSeedCatalog();
                          setFeedbackBanner({
                            type: 'success',
                            message: `Seeded ${count} flagship phones into Firestore.`,
                          });
                        } catch (err) {
                          setFeedbackBanner({
                            type: 'error',
                            message: formatFirestoreUiError(err),
                          });
                        }
                      }}
                      className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                    >
                      Seed Flagship Catalog
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startAddPhone}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Add Phone
                  </button>
                </div>
              </div>

              {/* 3 KPI Stat Cards matching reference */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div className="rounded-2xl bg-blue-50/90 border border-blue-100 p-6 text-center">
                  <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center mx-auto mb-3">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">Total Phones</p>
                  <p className="font-mono text-3xl font-bold text-slate-900 mt-1 tabular-nums">
                    {metrics.totalPhones}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {metrics.availablePhones} Available · {metrics.publishedPhones} Published
                  </p>
                </div>

                <div className="rounded-2xl bg-amber-50/90 border border-amber-100 p-6 text-center">
                  <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center mx-auto mb-3">
                    <CalendarCheck className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">Total Bookings</p>
                  <p className="font-mono text-3xl font-bold text-slate-900 mt-1 tabular-nums">
                    {metrics.totalBookings}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {metrics.pendingBookings} Pending · {metrics.confirmedBookings} Confirm Booking · {metrics.outOfStockBookings} Out of Stock
                  </p>
                </div>

                <div className="rounded-2xl bg-sky-50/90 border border-sky-100 p-6 text-center">
                  <div className="w-11 h-11 rounded-xl bg-sky-600 text-white flex items-center justify-center mx-auto mb-3">
                    <Users className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">Total Users</p>
                  <p className="font-mono text-3xl font-bold text-slate-900 mt-1 tabular-nums">
                    {metrics.totalUsers}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Registered customer accounts</p>
                </div>
              </div>

              {/* Recent Bookings Table matching reference */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Recent Bookings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('manage-bookings')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    View All →
                  </button>
                </div>

                {bookings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No customer bookings received yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">User</th>
                          <th className="py-3 px-4">Phone & Specs</th>
                          <th className="py-3 px-4">Date & Time</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings.slice(0, 6).map((b) => {
                          const details = resolveBookingDetails(
                            b,
                            catalogLookupPhones,
                            customerUsers
                          );
                          return (
                            <tr
                              key={b.id}
                              onClick={() => setSelectedBookingId(b.id)}
                              className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">
                                  {b.customerName}
                                </div>
                                <div className="text-xs text-slate-500 font-mono tabular-nums">
                                  {b.mobileNumber}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <PhoneStudioImage
                                    src={details.imageUrl}
                                    alt={details.phoneName}
                                    containerClassName="w-10 h-10 rounded-lg p-1 shrink-0"
                                    iconSizeClass="w-4 h-4"
                                    showFallbackTitle={false}
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-900">
                                      {details.phoneName}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {details.brand} · {details.ramStorage} · {details.color} ·{' '}
                                      <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                        {formatINR(details.price)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {formatDisplayDate(b.bookingDate)} · {b.bookingTime}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${
                                    b.status === 'Confirm Booking'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : b.status === 'Out of Stock' || b.status === 'Rejected'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : b.status === 'Cancelled'
                                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {b.status}
                                </span>
                              </td>
                              <td
                                className="py-3 px-4 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {b.status === 'Pending' ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={updatingBookingId === b.id}
                                      onClick={() => handleBookingDecision(b.id, 'Confirm Booking')}
                                      className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                                    >
                                      Confirm Booking
                                    </button>
                                    <button
                                      type="button"
                                      disabled={updatingBookingId === b.id}
                                      onClick={() => handleBookingDecision(b.id, 'Out of Stock')}
                                      className="px-3 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                                    >
                                      Out of Stock
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">View →</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ADD / EDIT PHONE */}
          {activeTab === 'add-phone' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    {editingPhoneId ? 'Edit Phone Details' : 'Add New Phone'}
                  </h1>
                  <p className="text-sm text-slate-600">
                    Enter model information, photo, pricing, availability, and full technical specifications
                  </p>
                </div>
                {editingPhoneId && (
                  <button
                    type="button"
                    onClick={startAddPhone}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
                  >
                    Switch to New Phone
                  </button>
                )}
              </div>

              <form
                onSubmit={handlePhoneSubmit}
                className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6"
                noValidate
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="phone-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Phone Name *
                    </label>
                    <input
                      id="phone-name"
                      type="text"
                      value={phoneForm.name}
                      onChange={(e) =>
                        setPhoneForm((p) => ({ ...p, name: e.target.value }))
                      }
                      placeholder="e.g. iPhone 16 Pro Max"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      required
                    />
                    {formErrors.name && (
                      <p className="text-xs text-red-600 mt-1">{formErrors.name}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="phone-brand"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Brand *
                    </label>
                    <input
                      id="phone-brand"
                      type="text"
                      list="add-phone-brand-options"
                      value={phoneForm.brand}
                      onChange={(e) =>
                        setPhoneForm((p) => ({ ...p, brand: e.target.value }))
                      }
                      placeholder="e.g. Apple, Samsung, Google, OnePlus"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      required
                    />
                    <datalist id="add-phone-brand-options">
                      {availableBrandsForSelect.map((b) => (
                        <option key={b.id} value={b.name} />
                      ))}
                    </datalist>
                    {formErrors.brand && (
                      <p className="text-xs text-red-600 mt-1">{formErrors.brand}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="phone-price"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Price (INR) *
                    </label>
                    <input
                      id="phone-price"
                      type="number"
                      min={1000}
                      max={10000000}
                      value={phoneForm.price}
                      onChange={(e) =>
                        setPhoneForm((p) => ({ ...p, price: e.target.value }))
                      }
                      placeholder="e.g. 119900"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                      required
                    />
                    {formErrors.price && (
                      <p className="text-xs text-red-600 mt-1">{formErrors.price}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="phone-status"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Stock Availability *
                    </label>
                    <select
                      id="phone-status"
                      value={phoneForm.status}
                      onChange={(e) =>
                        setPhoneForm((p) => ({
                          ...p,
                          status:
                            e.target.value === 'Out of Stock'
                              ? 'Out of Stock'
                              : 'Available',
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-blue-600"
                    >
                      <option value="Available">Available</option>
                      <option value="Out of Stock">Out of Stock</option>
                    </select>
                  </div>
                </div>

                {/* Photo URL or Upload */}
                <div className="space-y-3 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="phone-image-url"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Phone Photo (URL, Studio Preset, or Upload) *
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    <PhoneStudioImage
                      src={phoneForm.imageUrl}
                      alt={phoneForm.name || 'Phone preview'}
                      containerClassName="w-28 h-22 rounded-xl p-1.5 shrink-0"
                      iconSizeClass="w-7 h-7"
                      showFallbackTitle={false}
                    />
                    <div className="flex-1 w-full space-y-2">
                      <input
                        id="phone-image-url"
                        type="text"
                        value={phoneForm.imageUrl}
                        onChange={(e) =>
                          setPhoneForm((p) => ({ ...p, imageUrl: e.target.value }))
                        }
                        placeholder="https://... or /src/assets/images/..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {PRESET_PHONE_IMAGES.map((preset) => (
                          <button
                            key={preset.url}
                            type="button"
                            onClick={() =>
                              setPhoneForm((p) => ({ ...p, imageUrl: preset.url }))
                            }
                            className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-medium text-slate-700"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      {formErrors.imageUrl && (
                        <p className="text-xs text-red-600">{formErrors.imageUrl}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Full Specifications */}
                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    Full Specifications
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(
                      [
                        ['display', 'Display Size & Refresh Rate *', '6.3" Super Retina XDR OLED, 120Hz', true],
                        ['processor', 'Processor & Chipset *', 'Apple A18 Pro (3nm)', true],
                        ['ramStorage', 'RAM & Internal Storage *', '8GB RAM · 256GB NVMe', true],
                        ['camera', 'Rear Camera System *', '48MP Fusion + 48MP Ultra Wide', true],
                        ['frontCamera', 'Front Camera (Optional)', 'e.g. 16MP Selfie Camera', false],
                        ['battery', 'Battery & Charging Speed *', '3,582 mAh · 30W Fast Charge', true],
                        ['network', '5G & Network Support (Optional)', 'e.g. 5G, 4G VoLTE, Dual SIM', false],
                        ['os', 'Operating System & Version *', 'iOS 18 / Android 15', true],
                        ['color', 'Color Finish *', 'Blue Titanium', true],
                        ['fingerprintSensor', 'Fingerprint Sensor (Optional)', 'e.g. In-Display Fingerprint', false],
                        ['waterDustResistance', 'Water & Dust Resistance (Optional)', 'e.g. IP68 Water & Dust Resistance', false],
                        ['otherFeatures', 'Other Features (Optional)', 'e.g. NFC, Stereo Speakers, AI Features', false],
                      ] as const
                    ).map(([field, label, placeholder, isRequired]) => (
                      <div
                        key={field}
                        className={field === 'otherFeatures' ? 'md:col-span-2' : ''}
                      >
                        <label
                          htmlFor={`spec-${field}`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          {label}
                        </label>
                        <input
                          id={`spec-${field}`}
                          type="text"
                          value={phoneForm.specs[field] || ''}
                          onChange={(e) =>
                            setPhoneForm((p) => ({
                              ...p,
                              specs: { ...p.specs, [field]: e.target.value },
                            }))
                          }
                          placeholder={placeholder}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                          required={isRequired}
                        />
                        {formErrors[`specs.${field}`] && (
                          <p className="text-xs text-red-600 mt-1">
                            {formErrors[`specs.${field}`]}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Visibility toggles */}
                <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 pt-4">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={phoneForm.published}
                      onChange={(e) =>
                        setPhoneForm((p) => ({ ...p, published: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Published on storefront
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={phoneForm.featured}
                      onChange={(e) =>
                        setPhoneForm((p) => ({ ...p, featured: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Feature on Home Popular Smartphones
                  </label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('manage-phones')}
                    className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPhone}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                  >
                    {savingPhone
                      ? 'Saving...'
                      : editingPhoneId
                      ? 'Save Changes'
                      : 'Add Phone to Store'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: MANAGE PHONES */}
          {activeTab === 'manage-phones' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Manage Phones
                  </h1>
                  <p className="text-sm text-slate-600">
                    Edit specifications, publish/unpublish, toggle stock availability, or remove models
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startAddPhone}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  <PlusCircle className="w-4 h-4" />
                  Add Phone
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {phones.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No phones in Firestore yet. Click &ldquo;Add Phone&rdquo; or seed the flagship catalog from Dashboard.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Device</th>
                          <th className="py-3 px-4">Price</th>
                          <th className="py-3 px-4">Stock</th>
                          <th className="py-3 px-4">Visibility</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {phones.map((phone) => (
                          <tr key={phone.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <PhoneStudioImage
                                  src={phone.imageUrl}
                                  alt={phone.name}
                                  containerClassName="w-12 h-12 rounded-lg p-1 shrink-0"
                                  iconSizeClass="w-5 h-5"
                                  showFallbackTitle={false}
                                />
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    {phone.name}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {phone.brand} · {phone.specs.ramStorage}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {formatINR(phone.price)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleStock(phone)}
                                title="Click to toggle availability"
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                                  phone.status === 'Available'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                }`}
                              >
                                {phone.status}
                              </button>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleTogglePublished(phone)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                                  phone.published
                                    ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                }`}
                              >
                                {phone.published ? (
                                  <>
                                    <Eye className="w-3.5 h-3.5" />
                                    Published
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3.5 h-3.5" />
                                    Unpublished
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditPhone(phone)}
                                  aria-label={`Edit ${phone.name}`}
                                  className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {confirmDeleteId === phone.id ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await onDeletePhone(phone.id);
                                        setConfirmDeleteId(null);
                                        setFeedbackBanner({
                                          type: 'success',
                                          message: `${phone.name} removed from store.`,
                                        });
                                      } catch (err) {
                                        setConfirmDeleteId(null);
                                        setFeedbackBanner({
                                          type: 'error',
                                          message: formatFirestoreUiError(err),
                                        });
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                  >
                                    Confirm
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(phone.id)}
                                    aria-label={`Delete ${phone.name}`}
                                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3A: MANAGE PHONE NAMES (PHONE BRANDS & COLORS) */}
          {activeTab === 'manage-phone-names' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Manage Phone Names
                  </h1>
                  <p className="text-sm text-slate-600">
                    Add, edit, or delete all phone brand names and their colors — updates reflect immediately on the website
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {phoneBrands.length === 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const count = await onSeedPhoneBrands();
                          setFeedbackBanner({
                            type: 'success',
                            message: `Loaded ${count} phone brands into store.`,
                          });
                        } catch (err) {
                          setFeedbackBanner({
                            type: 'error',
                            message: formatFirestoreUiError(err),
                          });
                        }
                      }}
                      className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                    >
                      Load Default Brands
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startAddBrand}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Add Phone Brand
                  </button>
                </div>
              </div>

              {showBrandForm && (
                <form
                  onSubmit={handleBrandSubmit}
                  className="bg-white rounded-2xl border border-blue-200 p-6 space-y-5 shadow-xs"
                  noValidate
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <h2 className="font-display font-bold text-lg text-slate-900">
                      {editingBrandId ? 'Edit Phone Brand & Colors' : 'Add Phone Brand & Colors'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBrandForm(false);
                        setEditingBrandId(null);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Close Form
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="brand-name-entry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Phone Brand Name *
                      </label>
                      <input
                        id="brand-name-entry"
                        type="text"
                        value={brandForm.name}
                        onChange={(e) =>
                          setBrandForm((prev) => ({
                            ...prev,
                            name: e.target.value,
                            mark:
                              !editingBrandId && (!prev.mark || prev.mark === prev.name)
                                ? e.target.value
                                : prev.mark,
                          }))
                        }
                        placeholder="e.g. Apple, Samsung, Xiaomi, Nothing"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        required
                      />
                      {brandFormErrors.name && (
                        <p className="text-xs text-red-600 mt-1">{brandFormErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="brand-accent-entry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Brand Display Color *
                      </label>
                      <div className="flex items-center gap-2.5">
                        <input
                          id="brand-accent-entry"
                          type="color"
                          value={
                            /^#[0-9a-fA-F]{6}$/.test(brandForm.accentColor)
                              ? brandForm.accentColor
                              : '#1E3A8A'
                          }
                          onChange={(e) =>
                            setBrandForm((prev) => ({
                              ...prev,
                              accentColor: e.target.value,
                            }))
                          }
                          className="w-11 h-10 p-1 rounded-xl border border-slate-300 bg-white cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={brandForm.accentColor}
                          onChange={(e) =>
                            setBrandForm((prev) => ({
                              ...prev,
                              accentColor: e.target.value,
                            }))
                          }
                          placeholder="#1428A0"
                          aria-label="Brand hex color code"
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                        />
                      </div>
                      {brandFormErrors.accentColor && (
                        <p className="text-xs text-red-600 mt-1">
                          {brandFormErrors.accentColor}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="brand-mark-entry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Short Logo Text (Homepage Tile)
                      </label>
                      <input
                        id="brand-mark-entry"
                        type="text"
                        value={brandForm.mark}
                        onChange={(e) =>
                          setBrandForm((prev) => ({ ...prev, mark: e.target.value }))
                        }
                        placeholder="e.g. SAMSUNG, 1+, mi, Nothing"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      />
                      {brandFormErrors.mark && (
                        <p className="text-xs text-red-600 mt-1">{brandFormErrors.mark}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="brand-order-entry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Display Order
                      </label>
                      <input
                        id="brand-order-entry"
                        type="number"
                        min={0}
                        max={999}
                        value={brandForm.sortOrder}
                        onChange={(e) =>
                          setBrandForm((prev) => ({ ...prev, sortOrder: e.target.value }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                      />
                      {brandFormErrors.sortOrder && (
                        <p className="text-xs text-red-600 mt-1">{brandFormErrors.sortOrder}</p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="brand-colors-entry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Phone Colors (comma-separated or add below) *
                      </label>
                      <input
                        id="brand-colors-entry"
                        type="text"
                        value={brandForm.colorText}
                        onChange={(e) =>
                          setBrandForm((prev) => ({ ...prev, colorText: e.target.value }))
                        }
                        placeholder="e.g. Blue Titanium, Black Titanium, Natural Titanium"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        required
                      />
                      {brandFormErrors.colors && (
                        <p className="text-xs text-red-600 mt-1">{brandFormErrors.colors}</p>
                      )}
                    </div>
                  </div>

                  {/* Quick Color Builder */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={brandForm.newColorDraft}
                        onChange={(e) =>
                          setBrandForm((prev) => ({ ...prev, newColorDraft: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAppendBrandColorChip(brandForm.newColorDraft);
                          }
                        }}
                        placeholder="Add a color (e.g. Midnight Black)"
                        aria-label="Add single color"
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm focus:outline-none focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleAppendBrandColorChip(brandForm.newColorDraft)}
                        className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        + Add Color
                      </button>
                    </div>

                    {parseColorList(brandForm.colorText).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {parseColorList(brandForm.colorText).map((color) => (
                          <span
                            key={color}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-xs font-semibold text-slate-800"
                          >
                            <span>{color}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveBrandColorChipFromForm(color)}
                              aria-label={`Remove ${color}`}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-medium text-slate-500 mr-1">
                        Quick colors:
                      </span>
                      {[
                        'Obsidian Black',
                        'Silver Titanium',
                        'Blue Titanium',
                        'Desert Titanium',
                        'Emerald Green',
                        'Pearl White',
                      ].map((presetColor) => (
                        <button
                          key={presetColor}
                          type="button"
                          onClick={() => handleAppendBrandColorChip(presetColor)}
                          className="px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 text-[11px] text-slate-700"
                        >
                          + {presetColor}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBrandForm(false);
                        setEditingBrandId(null);
                      }}
                      className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingBrand}
                      className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                    >
                      {savingBrand
                        ? 'Saving...'
                        : editingBrandId
                        ? 'Save Brand & Colors'
                        : 'Add Phone Brand'}
                    </button>
                  </div>
                </form>
              )}

              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder="Search phone brand or color..."
                  aria-label="Search phone brands and colors"
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {filteredBrands.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 space-y-3">
                    <p>No phone brands found.</p>
                    <button
                      type="button"
                      onClick={startAddBrand}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Add Phone Brand
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Phone Brand</th>
                          <th className="py-3 px-4">Colors</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredBrands.map((brand) => {
                          const colors = parseColorList(brand.colors);
                          return (
                            <tr key={brand.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <span
                                    className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center font-display font-extrabold text-xs shrink-0 px-1 truncate"
                                    style={{ color: brand.accentColor }}
                                    title={`Tile color: ${brand.accentColor}`}
                                  >
                                    {brand.mark}
                                  </span>
                                  <div>
                                    <div className="font-semibold text-slate-900">
                                      {brand.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500">
                                      {brand.accentColor}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {colors.map((color) => (
                                    <span
                                      key={color}
                                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                                    >
                                      <span>{color}</span>
                                      {colors.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleRemoveSingleBrandColor(brand, color)
                                          }
                                          aria-label={`Delete color ${color} from ${brand.name}`}
                                          title={`Remove ${color}`}
                                          className="text-slate-400 hover:text-red-600"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditBrand(brand)}
                                    aria-label={`Edit ${brand.name} and colors`}
                                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  {confirmDeleteBrandId === brand.id ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await onDeletePhoneBrand(brand.id);
                                          setConfirmDeleteBrandId(null);
                                          setFeedbackBanner({
                                            type: 'success',
                                            message: `"${brand.name}" deleted from Phone Brands.`,
                                          });
                                        } catch (err) {
                                          setConfirmDeleteBrandId(null);
                                          setFeedbackBanner({
                                            type: 'error',
                                            message: formatFirestoreUiError(err),
                                          });
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                    >
                                      Confirm
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteBrandId(brand.id)}
                                      aria-label={`Delete ${brand.name}`}
                                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3B: MANAGE BANNERS (ADD / EDIT / DELETE) */}
          {activeTab === 'manage-banners' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Manage Homepage Banners
                  </h1>
                  <p className="text-sm text-slate-600">
                    Add, edit, reorder, hide, or delete banners shown in the homepage auto-rotating slider
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {banners.length === 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const count = await onSeedBanners();
                          setFeedbackBanner({
                            type: 'success',
                            message: `Loaded ${count} default slider banners into Firestore.`,
                          });
                        } catch (err) {
                          setFeedbackBanner({
                            type: 'error',
                            message: formatFirestoreUiError(err),
                          });
                        }
                      }}
                      className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                    >
                      Seed Default Banners
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startAddBanner}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Add New Banner
                  </button>
                </div>
              </div>

              {showBannerForm && (
                <form
                  onSubmit={handleBannerSubmit}
                  className="bg-white rounded-2xl border border-blue-200 p-6 space-y-5 shadow-xs"
                  noValidate
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <h2 className="font-display font-bold text-lg text-slate-900">
                      {editingBannerId ? 'Edit Banner' : 'Add New Banner'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBannerForm(false);
                        setEditingBannerId(null);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Close Form
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="banner-title"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Banner Title *
                      </label>
                      <input
                        id="banner-title"
                        type="text"
                        value={bannerForm.title}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, title: e.target.value }))
                        }
                        placeholder="e.g. iPhone 16 Pro"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        required
                      />
                      {bannerErrors.title && (
                        <p className="text-xs text-red-600 mt-1">{bannerErrors.title}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="banner-subtitle"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Banner Subtitle / Tagline *
                      </label>
                      <input
                        id="banner-subtitle"
                        type="text"
                        value={bannerForm.subtitle}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, subtitle: e.target.value }))
                        }
                        placeholder="e.g. More Power. More Possibilities."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        required
                      />
                      {bannerErrors.subtitle && (
                        <p className="text-xs text-red-600 mt-1">{bannerErrors.subtitle}</p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="banner-description"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Description
                      </label>
                      <input
                        id="banner-description"
                        type="text"
                        value={bannerForm.description}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, description: e.target.value }))
                        }
                        placeholder="Discover the latest iPhone with advanced camera and longer battery life."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      />
                      {bannerErrors.description && (
                        <p className="text-xs text-red-600 mt-1">{bannerErrors.description}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="banner-cta"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Button Text *
                      </label>
                      <input
                        id="banner-cta"
                        type="text"
                        value={bannerForm.ctaLabel}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, ctaLabel: e.target.value }))
                        }
                        placeholder="e.g. Book Now"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        required
                      />
                      {bannerErrors.ctaLabel && (
                        <p className="text-xs text-red-600 mt-1">{bannerErrors.ctaLabel}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="banner-brand-tag"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Brand Label (Optional)
                      </label>
                      <input
                        id="banner-brand-tag"
                        type="text"
                        value={bannerForm.brandTag}
                        onChange={(e) =>
                          setBannerForm((b) => ({
                            ...b,
                            brandTag: e.target.value,
                            targetBrand: b.targetBrand || e.target.value,
                          }))
                        }
                        placeholder="e.g. Apple, Samsung, Google"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="banner-target-brand"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Filter Brand On Click (Optional)
                      </label>
                      <input
                        id="banner-target-brand"
                        type="text"
                        value={bannerForm.targetBrand}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, targetBrand: e.target.value }))
                        }
                        placeholder="e.g. Apple"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="banner-order"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Slide Order *
                      </label>
                      <input
                        id="banner-order"
                        type="number"
                        min={0}
                        max={999}
                        value={bannerForm.sortOrder}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, sortOrder: e.target.value }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                        required
                      />
                      {bannerErrors.sortOrder && (
                        <p className="text-xs text-red-600 mt-1">{bannerErrors.sortOrder}</p>
                      )}
                    </div>
                  </div>

                  {/* Banner Image URL / Preset / Upload */}
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="banner-image-url"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Banner Image (URL, Preset, or Upload) *
                      </label>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Banner Photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleBannerImageUpload}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <div className="w-32 h-20 rounded-xl bg-[#040B24] border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                        {resolveOptimizedDisplayImageUrl(bannerForm.imageUrl) ? (
                          <img
                            src={resolveOptimizedDisplayImageUrl(bannerForm.imageUrl)}
                            alt="Banner preview"
                            width={128}
                            height={80}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-slate-400" aria-hidden="true" />
                        )}
                      </div>
                      <div className="flex-1 w-full space-y-2">
                        <input
                          id="banner-image-url"
                          type="text"
                          value={bannerForm.imageUrl}
                          onChange={(e) =>
                            setBannerForm((b) => ({ ...b, imageUrl: e.target.value }))
                          }
                          placeholder="https://... or /src/assets/images/..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {[...PRESET_BANNER_IMAGES, ...PRESET_PHONE_IMAGES].map((preset) => (
                            <button
                              key={preset.url}
                              type="button"
                              onClick={() =>
                                setBannerForm((b) => ({ ...b, imageUrl: preset.url }))
                              }
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-medium text-slate-700"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        {bannerErrors.imageUrl && (
                          <p className="text-xs text-red-600">{bannerErrors.imageUrl}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between flex-wrap gap-4 border-t border-slate-100 pt-4">
                    <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bannerForm.active}
                        onChange={(e) =>
                          setBannerForm((b) => ({ ...b, active: e.target.checked }))
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      Active on homepage banner slider
                    </label>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBannerForm(false);
                          setEditingBannerId(null);
                        }}
                        className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingBanner}
                        className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                      >
                        {savingBanner
                          ? 'Saving...'
                          : editingBannerId
                          ? 'Save Banner Changes'
                          : 'Add Banner'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {banners.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 space-y-2">
                    <p>No custom banners saved in Firestore yet (default banners are shown on homepage).</p>
                    <p>Click &ldquo;Add New Banner&rdquo; or &ldquo;Seed Default Banners&rdquo; above to manage slides.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Slide</th>
                          <th className="py-3 px-4">Order</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {banners.map((banner) => (
                          <tr key={banner.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                {resolveOptimizedDisplayImageUrl(banner.imageUrl) ? (
                                  <img
                                    src={resolveOptimizedDisplayImageUrl(banner.imageUrl)}
                                    alt={banner.title}
                                    width={80}
                                    height={48}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    className="w-20 h-12 rounded-lg object-cover bg-[#040B24] border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-20 h-12 rounded-lg bg-[#040B24] border border-slate-200 shrink-0 flex items-center justify-center">
                                    <ImageIcon className="w-5 h-5 text-slate-400" aria-hidden="true" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900">
                                    {banner.title}
                                  </div>
                                  <div className="text-xs text-slate-500 truncate max-w-xs">
                                    {banner.subtitle}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                              #{banner.sortOrder}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleBannerActive(banner)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                                  banner.active
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                }`}
                              >
                                {banner.active ? (
                                  <>
                                    <Eye className="w-3.5 h-3.5" />
                                    Active
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3.5 h-3.5" />
                                    Hidden
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditBanner(banner)}
                                  aria-label={`Edit banner ${banner.title}`}
                                  className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {confirmDeleteBannerId === banner.id ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await onDeleteBanner(banner.id);
                                        setConfirmDeleteBannerId(null);
                                        setFeedbackBanner({
                                          type: 'success',
                                          message: `Banner "${banner.title}" deleted.`,
                                        });
                                      } catch (err) {
                                        setConfirmDeleteBannerId(null);
                                        setFeedbackBanner({
                                          type: 'error',
                                          message: formatFirestoreUiError(err),
                                        });
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                  >
                                    Confirm
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBannerId(banner.id)}
                                    aria-label={`Delete banner ${banner.title}`}
                                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: MANAGE BOOKINGS */}
          {activeTab === 'manage-bookings' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Manage Bookings
                </h1>
                <p className="text-sm text-slate-600">
                  Real-time booking queue — confirm bookings, mark out of stock, or click any booking for complete mobile & customer details
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                    placeholder="Search mobile number, customer, phone..."
                    aria-label="Search bookings by customer mobile number or name"
                    className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  {bookingSearch && (
                    <button
                      type="button"
                      onClick={() => setBookingSearch('')}
                      aria-label="Clear booking search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      'All',
                      'Pending',
                      'Confirm Booking',
                      'Out of Stock',
                      ...(bookings.some((b) => b.status === 'Rejected')
                        ? (['Rejected'] as const)
                        : []),
                      'Cancelled',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setBookingStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        bookingStatusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBookings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  No matching bookings found.
                </div>
              ) : isBookingSearchActive ? (
                <div className="space-y-4">
                  {filteredBookings.map((b) => {
                    const details = resolveBookingDetails(
                      b,
                      catalogLookupPhones,
                      customerUsers
                    );
                    const specs = details.fullSpecs;
                    const statusPillClasses =
                      b.status === 'Confirm Booking'
                        ? 'bg-emerald-500 text-white'
                        : b.status === 'Out of Stock' || b.status === 'Rejected'
                        ? 'bg-red-600 text-white'
                        : b.status === 'Cancelled'
                        ? 'bg-slate-500 text-white'
                        : 'bg-amber-500 text-white';

                    return (
                      <article
                        key={b.id}
                        data-testid={`admin-booking-search-card-${b.id}`}
                        onClick={() => setSelectedBookingId(b.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBookingId(b.id);
                          }
                        }}
                        className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-xs hover:shadow-sm p-5 sm:p-6 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200/80">
                          <h2 className="font-display font-bold text-lg sm:text-xl text-[#09205E]">
                            Gurudev Mobile Store
                          </h2>
                          <span className="text-xs font-mono text-slate-400">
                            #{b.id}
                          </span>
                        </div>

                        <div className="flex flex-col md:flex-row gap-6 items-start justify-between">
                          <div className="flex-1 w-full min-w-0">
                            <dl className="grid grid-cols-[130px_1fr] sm:grid-cols-[155px_1fr] gap-y-2 gap-x-3 text-sm">
                              <dt className="font-bold text-slate-900">Customer Name:</dt>
                              <dd className="font-semibold text-slate-900 break-words">
                                {details.customerName}
                              </dd>

                              <dt className="font-bold text-slate-900">Customer Mobile:</dt>
                              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                                {details.mobileNumber}
                              </dd>

                              <dt className="font-bold text-slate-900">Phone Model:</dt>
                              <dd className="font-medium text-slate-900 break-words">
                                {details.modelName}
                              </dd>

                              <dt className="font-bold text-slate-900">RAM:</dt>
                              <dd className="text-slate-800 break-words">{specs.ram}</dd>

                              <dt className="font-bold text-slate-900">Storage:</dt>
                              <dd className="text-slate-800 break-words">{specs.storage}</dd>

                              <dt className="font-bold text-slate-900">Display:</dt>
                              <dd className="text-slate-800 break-words">{specs.display}</dd>

                              <dt className="font-bold text-slate-900">Battery:</dt>
                              <dd className="text-slate-800 break-words">{specs.battery}</dd>

                              <dt className="font-bold text-slate-900">Color:</dt>
                              <dd className="text-slate-800 break-words">{specs.color}</dd>
                            </dl>

                            <div className="border-t border-slate-200/80 my-3.5" />

                            <dl className="grid grid-cols-[130px_1fr] sm:grid-cols-[155px_1fr] gap-y-2.5 gap-x-3 text-sm items-center">
                              <dt className="font-bold text-slate-900">Booking Date:</dt>
                              <dd className="font-medium text-slate-900 tabular-nums">
                                {formatReadableBookingDate(b.bookingDate)}
                                {b.bookingTime ? (
                                  <span className="text-slate-500 font-normal">
                                    {' '}
                                    · {b.bookingTime}
                                  </span>
                                ) : null}
                              </dd>

                              <dt className="font-bold text-slate-900">Booking Status:</dt>
                              <dd>
                                <span
                                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shadow-xs ${statusPillClasses}`}
                                >
                                  {b.status === 'Confirm Booking' && (
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  {b.status === 'Pending' && (
                                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  {(b.status === 'Out of Stock' || b.status === 'Rejected') && (
                                    <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  {b.status}
                                </span>
                              </dd>
                            </dl>

                            <div
                              className="mt-5 flex flex-wrap items-center gap-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handlePrintBookingDetails(b.id)}
                                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
                              >
                                <Printer className="w-4 h-4" aria-hidden="true" />
                                Print Details
                              </button>

                              {b.status === 'Pending' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={updatingBookingId === b.id}
                                    onClick={() =>
                                      handleBookingDecision(b.id, 'Confirm Booking')
                                    }
                                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                                  >
                                    <Check className="w-4 h-4" aria-hidden="true" />
                                    Confirm Booking
                                  </button>
                                  <button
                                    type="button"
                                    disabled={updatingBookingId === b.id}
                                    onClick={() =>
                                      handleBookingDecision(b.id, 'Out of Stock')
                                    }
                                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                                  >
                                    <AlertCircle className="w-4 h-4" aria-hidden="true" />
                                    Out of Stock
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="w-full md:w-52 lg:w-56 shrink-0 flex items-center justify-center">
                            <PhoneStudioImage
                              src={details.imageUrl}
                              alt={details.phoneName}
                              containerClassName="w-48 h-56 sm:w-52 sm:h-60 rounded-2xl bg-slate-50/70 border border-slate-200/80 p-3"
                              iconSizeClass="w-12 h-12"
                              showFallbackTitle={false}
                            />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-5">
                  {filteredBookings.map((b) => {
                    const details = resolveBookingDetails(
                      b,
                      catalogLookupPhones,
                      customerUsers
                    );
                    const specs = details.fullSpecs;
                    const supports5G = specs.network.toLowerCase().includes('5g');
                    const statusBadgeClasses =
                      b.status === 'Confirm Booking'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : b.status === 'Out of Stock' || b.status === 'Rejected'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : b.status === 'Cancelled'
                        ? 'bg-slate-100 text-slate-600 border-slate-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';

                    return (
                      <article
                        key={b.id}
                        data-testid={`admin-booking-card-${b.id}`}
                        onClick={() => setSelectedBookingId(b.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBookingId(b.id);
                          }
                        }}
                        className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-xs hover:shadow-sm overflow-hidden transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        {/* Top Header Strip: Booking ID, Booking Date & Status */}
                        <div className="px-4 sm:px-5 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                            <div className="inline-flex items-center gap-1.5 min-w-0">
                              <Calendar className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                              <span className="text-slate-500 font-medium">Booking ID:</span>
                              <span className="font-mono font-bold text-blue-700 break-all">
                                #{b.id}
                              </span>
                            </div>
                            <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                              |
                            </span>
                            <div className="inline-flex items-center gap-1.5">
                              <Calendar className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                              <span className="text-slate-500 font-medium">Booking Date:</span>
                              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                {formatDisplayDate(b.bookingDate)} · {b.bookingTime}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shrink-0 ${statusBadgeClasses}`}
                          >
                            {b.status === 'Confirm Booking' && (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {(b.status === 'Out of Stock' || b.status === 'Rejected') && (
                              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {b.status}
                          </span>
                        </div>

                        {/* Main Body: High-Res Phone Photo + Name/Price + Uniform Full Specs */}
                        <div className="p-4 sm:p-5 flex flex-col md:flex-row gap-5 items-start">
                          <div className="w-full md:w-44 lg:w-48 shrink-0">
                            <PhoneStudioImage
                              src={details.imageUrl}
                              alt={details.phoneName}
                              containerClassName="w-full h-48 sm:h-52 md:h-52 rounded-2xl bg-slate-50 border border-slate-200/80 p-3"
                              iconSizeClass="w-12 h-12"
                              showFallbackTitle={false}
                            />
                          </div>

                          <div className="flex-1 min-w-0 w-full space-y-3">
                            {/* Top Name & Price */}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                                  {details.phoneName}
                                </h2>
                                {supports5G && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                    5G
                                  </span>
                                )}
                              </div>
                              <p className="font-mono font-extrabold text-xl sm:text-2xl text-blue-600 tabular-nums mt-0.5">
                                {formatINR(details.price)}
                              </p>
                            </div>

                            {/* Phone Details Section Header */}
                            <div className="bg-blue-50/90 border border-blue-100 rounded-xl px-3.5 py-2 flex items-center gap-2 text-blue-800">
                              <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span className="font-display font-bold text-xs sm:text-sm">
                                Phone Details
                              </span>
                            </div>

                            {/* Uniform Complete Specification Grid */}
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-[13px]">
                              {/* Left Column: Brand, Model, Prominent RAM -> Storage, Color, Display, Processor */}
                              <div className="space-y-1.5">
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Brand
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.brand}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Model
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.model}
                                  </span>
                                </div>

                                {/* Prominent Memory & Storage Stack (RAM on top, Internal Storage right below) */}
                                <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-2.5 py-2 space-y-1.5 my-1">
                                  <div className="flex items-start gap-2">
                                    <span className="w-24 shrink-0 text-blue-800 font-bold">
                                      RAM
                                    </span>
                                    <span className="text-blue-400 shrink-0">:</span>
                                    <span className="font-bold text-slate-950 break-words">
                                      {specs.ram}
                                    </span>
                                  </div>
                                  <div className="flex items-start gap-2 pt-1 border-t border-blue-100/80">
                                    <span className="w-24 shrink-0 text-blue-800 font-bold">
                                      Storage
                                    </span>
                                    <span className="text-blue-400 shrink-0">:</span>
                                    <span className="font-bold text-slate-950 break-words">
                                      {specs.storage}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Color
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.color}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Display
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.display}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Processor
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.processor}
                                  </span>
                                </div>
                              </div>

                              {/* Right Column: Rear Camera, Front Camera, Battery, Network, OS, Fingerprint, Water & Dust, Other */}
                              <div className="space-y-1.5">
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Rear Camera
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.rearCamera}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Front Camera
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.frontCamera}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Battery
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.battery}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Network
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.network}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    OS
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.os}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Fingerprint
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.fingerprintSensor}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Water &amp; Dust
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.waterDustResistance}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="w-28 shrink-0 text-slate-500 font-medium">
                                    Other Features
                                  </span>
                                  <span className="text-slate-400 shrink-0">:</span>
                                  <span className="font-semibold text-slate-900 break-words">
                                    {specs.otherFeatures}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Bottom Footer Strip: Customer, Contact, Request Time + Actions */}
                        <div className="px-4 sm:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 text-xs flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <UserIcon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <span className="text-slate-500 block leading-tight">
                                  Customer:
                                </span>
                                <span className="font-bold text-slate-900 truncate block">
                                  {b.customerName}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <PhoneIcon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <span className="text-slate-500 block leading-tight">
                                  Contact:
                                </span>
                                <span className="font-mono font-bold text-slate-900 tabular-nums block">
                                  {b.mobileNumber}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <Calendar className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <span className="text-slate-500 block leading-tight">
                                  Request Time:
                                </span>
                                <span className="font-mono font-bold text-slate-900 tabular-nums block">
                                  {formatDisplayDate(b.bookingDate)} · {b.bookingTime}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-2 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {b.status !== 'Confirm Booking' && b.status !== 'Cancelled' && (
                              <button
                                type="button"
                                disabled={updatingBookingId === b.id}
                                onClick={() => handleBookingDecision(b.id, 'Confirm Booking')}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Check className="w-4 h-4" />
                                Confirm Booking
                              </button>
                            )}
                            {b.status !== 'Out of Stock' && b.status !== 'Cancelled' && (
                              <button
                                type="button"
                                disabled={updatingBookingId === b.id}
                                onClick={() => handleBookingDecision(b.id, 'Out of Stock')}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                              >
                                <AlertCircle className="w-4 h-4" />
                                Out of Stock
                              </button>
                            )}
                            {b.status === 'Cancelled' && (
                              <span className="text-xs text-slate-500 font-medium">
                                Cancelled by customer
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: USERS */}
          {activeTab === 'users' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Registered Users
                </h1>
                <p className="text-sm text-slate-600">
                  Customer directory and store account roles
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {customerUsers.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No customer accounts recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Full Name</th>
                          <th className="py-3 px-4">Email</th>
                          <th className="py-3 px-4">Mobile Number</th>
                          <th className="py-3 px-4">Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customerUsers.map((u) => (
                          <tr key={u.uid} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {u.fullName}
                            </td>
                            <td className="py-3 px-4 text-slate-600">{u.email}</td>
                            <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                              {u.phoneNumber || '—'}
                            </td>
                            <td className="py-3 px-4">
                              <span className="inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border bg-slate-100 text-slate-700 border-slate-200">
                                Customer
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5B: DELETED USERS RECOVERY (OWNER-ONLY RESTORE & PERMANENT DELETE) */}
          {activeTab === 'deleted-users-recovery' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Deleted Users Recovery
                  </h1>
                  <p className="text-sm text-slate-600">
                    Owner-only recovery vault to restore deleted customer accounts, data, and booking history or permanently purge records
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                  Deleted Accounts: {deletedUserArchives.length}
                </span>
              </div>

              {/* Search Toolbar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={recoverySearch}
                    onChange={(e) => setRecoverySearch(e.target.value)}
                    placeholder="Search deleted user by Gmail, name, mobile, or date..."
                    aria-label="Search deleted users"
                    className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div className="text-xs text-slate-500">
                  Restricted strictly to Store Owner ({ADMIN_EMAIL})
                </div>
              </div>

              {/* Deleted Users Table */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {filteredDeletedArchives.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 space-y-2">
                    <p>
                      {deletedUserArchives.length === 0
                        ? 'No deleted customer accounts awaiting recovery.'
                        : 'No deleted accounts match your search query.'}
                    </p>
                    {recoverySearch && (
                      <button
                        type="button"
                        onClick={() => setRecoverySearch('')}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Gmail Address</th>
                          <th className="py-3 px-4">Delete Date</th>
                          <th className="py-3 px-4">Saved Data</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredDeletedArchives.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50/70 align-middle">
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-900">
                                {entry.fullName}
                              </div>
                              <div className="text-xs font-mono text-slate-500 tabular-nums">
                                {entry.phoneNumber || 'No mobile saved'}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 break-all font-medium">
                              {entry.email}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-mono text-slate-700 whitespace-nowrap tabular-nums">
                              {formatDeletedAccountDate(entry.deletedAtMs)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border bg-slate-100 text-slate-700 border-slate-200 font-mono tabular-nums">
                                {entry.bookingCount} Booking{entry.bookingCount === 1 ? '' : 's'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecoveryActionError('');
                                    setRestoreTargetArchive(entry);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecoveryActionError('');
                                    setPermanentDeleteTargetArchive(entry);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Permanent Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: USER MANAGEMENT (OWNER-ONLY BLOCK / UNBLOCK, SEARCH, HISTORY) */}
          {activeTab === 'user-management' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    User Management
                  </h1>
                  <p className="text-sm text-slate-600">
                    Search customers, review booking history, and manage temporary or permanent account blocks
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
                    Active: {userManagementCounts.active}
                  </span>
                  <span className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
                    Blocked: {userManagementCounts.blocked}
                  </span>
                </div>
              </div>

              {/* Search & Status Filter Toolbar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={userMgmtSearch}
                    onChange={(e) => setUserMgmtSearch(e.target.value)}
                    placeholder="Search by customer name, Gmail, mobile, reason..."
                    aria-label="Search customers in user management"
                    className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0" role="group" aria-label="Filter users by account status">
                  {(
                    [
                      ['all', `All (${userManagementCounts.all})`],
                      ['active', `Active (${userManagementCounts.active})`],
                      ['blocked', `Blocked (${userManagementCounts.blocked})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setUserMgmtStatusFilter(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        userMgmtStatusFilter === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Customer Accounts Table */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {filteredManagedUsers.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 space-y-2">
                    <p>
                      {customerUsers.length === 0
                        ? 'No customer accounts registered yet.'
                        : 'No customers match your search or status filter.'}
                    </p>
                    {(userMgmtSearch || userMgmtStatusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMgmtSearch('');
                          setUserMgmtStatusFilter('all');
                        }}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        Clear Search &amp; Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Mobile</th>
                          <th className="py-3 px-4">Bookings</th>
                          <th className="py-3 px-4">Account Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredManagedUsers.map((u) => {
                          const blockRecord = blocksByUid[u.uid];
                          const isBlocked = isUserCurrentlyBlocked(blockRecord);
                          const isExpiredTemp =
                            Boolean(blockRecord?.blocked) &&
                            blockRecord?.blockType === 'temporary' &&
                            !isBlocked;
                          const userHistory = bookingsByUserId[u.uid] || [];
                          const confirmedCount = userHistory.filter(
                            (b) => normalizeBookingStatus(b.status) === 'Confirm Booking'
                          ).length;

                          return (
                            <tr key={u.uid} className="hover:bg-slate-50/70 align-top">
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-slate-900">
                                  {u.fullName}
                                </div>
                                <div className="text-xs text-slate-500 break-all">
                                  {u.email}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                                {u.phoneNumber || '—'}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                  {userHistory.length} Total
                                </div>
                                {userHistory.length > 0 && (
                                  <div className="text-[11px] text-slate-500">
                                    {confirmedCount} Confirmed
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 min-w-[200px]">
                                {isBlocked && blockRecord ? (
                                  <div className="space-y-1">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                                        blockRecord.blockType === 'temporary'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-red-50 text-red-700 border-red-200'
                                      }`}
                                    >
                                      <Ban className="w-3 h-3" aria-hidden="true" />
                                      {blockRecord.blockType === 'temporary'
                                        ? 'Blocked (Temporary)'
                                        : 'Blocked (Permanent)'}
                                    </span>
                                    {blockRecord.blockType === 'temporary' &&
                                      blockRecord.blockExpiresAtMs && (
                                        <p className="text-[11px] text-amber-800 font-medium">
                                          Until {formatUserBlockExpiry(blockRecord.blockExpiresAtMs)}
                                        </p>
                                      )}
                                    {blockRecord.reason && (
                                      <p className="text-[11px] text-slate-600 leading-snug max-w-xs">
                                        Reason: {blockRecord.reason}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">
                                      <Check className="w-3 h-3" aria-hidden="true" />
                                      Active
                                    </span>
                                    {isExpiredTemp && (
                                      <p className="text-[11px] text-slate-500">
                                        Previous temporary block expired
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setHistoryTargetUser(u)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 text-slate-700 hover:text-blue-700 text-xs font-semibold transition-colors"
                                  >
                                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                                    Booking History ({userHistory.length})
                                  </button>

                                  {isBlocked ? (
                                    <button
                                      type="button"
                                      onClick={() => setUnblockingTargetUser(u)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                                    >
                                      <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                                      Unblock
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openBlockUserModal(u)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                                    >
                                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                      Block
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Block Customer Modal (Temporary / Permanent + Written Reason) */}
      {blockingTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-user-modal-title"
          onClick={() => !savingBlockAction && setBlockingTargetUser(null)}
        >
          <div
            className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-red-50/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="block-user-modal-title"
                    className="font-display text-lg font-bold text-slate-900"
                  >
                    Block Customer Account
                  </h2>
                  <p className="text-xs text-slate-600">
                    {blockingTargetUser.fullName} · {blockingTargetUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingBlockAction}
                onClick={() => setBlockingTargetUser(null)}
                aria-label="Close block user dialog"
                className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBlockUser} className="p-6 space-y-5" noValidate>
              {blockFormErrors.submit && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
                >
                  {blockFormErrors.submit}
                </div>
              )}

              {/* Block Type Selector: Temporary vs Permanent */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  Block Type *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setBlockTypeInput('temporary')}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      blockTypeInput === 'temporary'
                        ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-semibold text-sm text-slate-900">
                      Temporary Block
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Automatically unblocks after selected hours/days
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBlockTypeInput('permanent')}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      blockTypeInput === 'permanent'
                        ? 'border-red-600 bg-red-50/70 ring-2 ring-red-600/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-semibold text-sm text-slate-900">
                      Permanent Block
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Stays blocked until you manually unblock
                    </p>
                  </button>
                </div>
              </div>

              {/* Temporary Duration Selector */}
              {blockTypeInput === 'temporary' && (
                <div className="space-y-2 rounded-2xl bg-amber-50/60 border border-amber-200/80 p-4">
                  <label
                    htmlFor="block-duration-hours"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Block Duration (Hours) *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ['24', '1 Day'],
                      ['72', '3 Days'],
                      ['168', '7 Days'],
                      ['720', '30 Days'],
                    ].map(([hrs, label]) => (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setBlockDurationHours(hrs)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                          blockDurationHours === hrs
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-white border-amber-200 text-amber-900 hover:bg-amber-100/60'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <input
                    id="block-duration-hours"
                    type="number"
                    min={1}
                    max={8760}
                    value={blockDurationHours}
                    onChange={(e) => setBlockDurationHours(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono focus:outline-none focus:border-amber-600"
                    required
                  />
                  {Number(blockDurationHours) >= 1 && (
                    <p className="text-[11px] text-amber-900">
                      Auto-expires around:{' '}
                      <strong>
                        {formatUserBlockExpiry(
                          computeTemporaryBlockExpiryMs(Number(blockDurationHours))
                        )}
                      </strong>
                    </p>
                  )}
                  {blockFormErrors.durationHours && (
                    <p className="text-xs text-red-600">{blockFormErrors.durationHours}</p>
                  )}
                </div>
              )}

              {/* Reason Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="block-reason-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Reason for Blocking *
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {blockReasonInput.trim().length}/300
                  </span>
                </div>
                <textarea
                  id="block-reason-input"
                  rows={3}
                  maxLength={300}
                  value={blockReasonInput}
                  onChange={(e) => setBlockReasonInput(e.target.value)}
                  placeholder="Write the clear reason (e.g. Repeated no-show bookings or spam activity)..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/20"
                  required
                />
                {blockFormErrors.reason && (
                  <p className="text-xs text-red-600">{blockFormErrors.reason}</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Blocked users are immediately logged out and prevented from signing in or creating new phone bookings.
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  disabled={savingBlockAction}
                  onClick={() => setBlockingTargetUser(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBlockAction}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                >
                  {savingBlockAction ? 'Blocking...' : 'Confirm Block'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unblock Customer Confirmation Modal */}
      {unblockingTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unblock-user-modal-title"
          onClick={() => !savingBlockAction && setUnblockingTargetUser(null)}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <Unlock className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2
                  id="unblock-user-modal-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  Unblock Customer Account
                </h2>
                <p className="text-sm text-slate-600">
                  Allow <strong>{unblockingTargetUser.fullName}</strong> ({unblockingTargetUser.email}) to log in and book phones again?
                </p>
                {blocksByUid[unblockingTargetUser.uid]?.reason && (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-2.5 border border-slate-200 mt-2">
                    Previous reason: {blocksByUid[unblockingTargetUser.uid].reason}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={savingBlockAction}
                  onClick={() => setUnblockingTargetUser(null)}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingBlockAction}
                  onClick={handleConfirmUnblockUser}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                >
                  {savingBlockAction ? 'Unblocking...' : 'Yes, Unblock'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Restore Deleted Account Confirmation Modal */}
      {restoreTargetArchive && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-user-modal-title"
          onClick={() => !recoveryActionLoading && setRestoreTargetArchive(null)}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <RotateCcw className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2
                  id="restore-user-modal-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  Restore Deleted Account
                </h2>
                <p className="text-sm text-slate-600">
                  Are you sure you want to restore{' '}
                  <strong>{restoreTargetArchive.fullName}</strong> (
                  <span className="break-all">{restoreTargetArchive.email}</span>)? Their old
                  account, personal data, and{' '}
                  <strong>{restoreTargetArchive.bookingCount}</strong> archived booking(s)
                  will be restored.
                </p>
                <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-200 mt-2 text-left space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700">Deleted Date:</span>{' '}
                    {formatDeletedAccountDate(restoreTargetArchive.deletedAtMs)}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Archived Bookings:</span>{' '}
                    {restoreTargetArchive.bookingCount}
                  </div>
                </div>
                {recoveryActionError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium text-left"
                  >
                    {recoveryActionError}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={recoveryActionLoading}
                  onClick={() => setRestoreTargetArchive(null)}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={recoveryActionLoading}
                  onClick={handleConfirmRestoreArchive}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                >
                  {recoveryActionLoading ? 'Restoring...' : 'Yes, Restore Account'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Archived User Confirmation Modal */}
      {permanentDeleteTargetArchive && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="permanent-delete-user-modal-title"
          onClick={() => !recoveryActionLoading && setPermanentDeleteTargetArchive(null)}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2
                  id="permanent-delete-user-modal-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  Permanent Delete Account
                </h2>
                <p className="text-sm text-slate-600">
                  Are you sure you want to permanently delete{' '}
                  <strong>{permanentDeleteTargetArchive.fullName}</strong> (
                  <span className="break-all">{permanentDeleteTargetArchive.email}</span>)? This
                  action cannot be undone and will permanently erase their recovery archive
                  and booking history while keeping this Gmail permanently blocked.
                </p>
                <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-200 mt-2 text-left space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700">Deleted Date:</span>{' '}
                    {formatDeletedAccountDate(permanentDeleteTargetArchive.deletedAtMs)}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Archived Bookings:</span>{' '}
                    {permanentDeleteTargetArchive.bookingCount}
                  </div>
                </div>
                {recoveryActionError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium text-left"
                  >
                    {recoveryActionError}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={recoveryActionLoading}
                  onClick={() => setPermanentDeleteTargetArchive(null)}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={recoveryActionLoading}
                  onClick={handleConfirmPermanentDeleteArchive}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                >
                  {recoveryActionLoading ? 'Deleting...' : 'Yes, Permanent Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Booking History Modal */}
      {historyTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-history-modal-title"
          onClick={() => setHistoryTargetUser(null)}
        >
          <div
            className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="user-history-modal-title"
                  className="font-display text-lg font-bold text-slate-900 truncate"
                >
                  Booking History — {historyTargetUser.fullName}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {historyTargetUser.email}
                  {historyTargetUser.phoneNumber ? ` · ${historyTargetUser.phoneNumber}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTargetUser(null)}
                aria-label="Close booking history modal"
                className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {(() => {
                const userBlock = blocksByUid[historyTargetUser.uid];
                const isBlockedNow = isUserCurrentlyBlocked(userBlock);
                const userBookingsList = [...(bookingsByUserId[historyTargetUser.uid] || [])].sort(
                  (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
                );

                return (
                  <>
                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-600">
                            Account Status:
                          </span>
                          {isBlockedNow && userBlock ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                                userBlock.blockType === 'temporary'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              {userBlock.blockType === 'temporary'
                                ? 'Blocked (Temporary)'
                                : 'Blocked (Permanent)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">
                              Active
                            </span>
                          )}
                        </div>
                        {isBlockedNow && userBlock?.reason && (
                          <p className="text-xs text-slate-600">
                            Reason: {userBlock.reason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {isBlockedNow ? (
                          <button
                            type="button"
                            onClick={() => setUnblockingTargetUser(historyTargetUser)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                            Unblock Account
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBlockUserModal(historyTargetUser)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                          >
                            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            Block Account
                          </button>
                        )}
                      </div>
                    </div>

                    {userBookingsList.length === 0 ? (
                      <div className="p-8 text-center rounded-2xl border border-slate-200 text-sm text-slate-500">
                        This customer has not placed any phone bookings yet.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {userBookingsList.map((b) => {
                          const details = resolveBookingDetails(
                            b,
                            catalogLookupPhones,
                            customerUsers
                          );
                          return (
                            <div
                              key={b.id}
                              className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-blue-200 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <PhoneStudioImage
                                  src={details.imageUrl}
                                  alt={details.phoneName}
                                  containerClassName="w-14 h-16 rounded-xl p-1.5 shrink-0"
                                  iconSizeClass="w-5 h-5"
                                  showFallbackTitle={false}
                                />
                                <div className="min-w-0 space-y-0.5">
                                  <div className="font-semibold text-slate-900 truncate">
                                    {details.phoneName}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {details.brand} · {details.ramStorage} · {details.color}
                                  </div>
                                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                                    {formatDisplayDate(b.bookingDate)} · {b.bookingTime} ·{' '}
                                    <span className="font-bold text-slate-900">
                                      {formatINR(details.price)}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${
                                    b.status === 'Confirm Booking'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : b.status === 'Out of Stock' || b.status === 'Rejected'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : b.status === 'Cancelled'
                                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {b.status}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedBookingId(b.id)}
                                  className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                                >
                                  View Details
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Unified Admin Booking Details Modal (Complete Mobile & User Info in One Place) */}
      {selectedBookingDetails && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-booking-detail-title"
          onClick={() => setSelectedBookingId(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="admin-booking-detail-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  Complete Booking Details
                </h2>
                <p className="text-xs font-mono text-slate-500 truncate">
                  Booking ID: {selectedBookingDetails.booking.id}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                    selectedBookingDetails.booking.status === 'Confirm Booking'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : selectedBookingDetails.booking.status === 'Out of Stock' ||
                        selectedBookingDetails.booking.status === 'Rejected'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : selectedBookingDetails.booking.status === 'Cancelled'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {selectedBookingDetails.booking.status}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBookingId(null)}
                  aria-label="Close booking details modal"
                  className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Mobile Details */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
                <PhoneStudioImage
                  src={selectedBookingDetails.imageUrl}
                  alt={selectedBookingDetails.phoneName}
                  containerClassName="w-36 h-40 rounded-2xl p-2.5 shrink-0 bg-white border border-slate-200/70"
                  iconSizeClass="w-10 h-10"
                  showFallbackTitle={false}
                />
                <div className="flex-1 w-full space-y-3 min-w-0">
                  <div className="text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <h3 className="font-display text-xl font-extrabold text-slate-900">
                        {selectedBookingDetails.phoneName}
                      </h3>
                      {selectedBookingDetails.fullSpecs.network.toLowerCase().includes('5g') && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          5G
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xl font-extrabold text-blue-600 tabular-nums mt-0.5">
                      {formatINR(selectedBookingDetails.price)}
                    </p>
                  </div>

                  {/* Prominent RAM -> Storage Vertical Stack */}
                  <div className="bg-blue-50/80 rounded-xl border border-blue-100 p-3 space-y-1.5 text-xs">
                    <div className="flex items-start gap-2">
                      <span className="w-24 shrink-0 font-bold text-blue-800">RAM</span>
                      <span className="text-blue-400">:</span>
                      <span className="font-bold text-slate-950">
                        {selectedBookingDetails.fullSpecs.ram}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 pt-1.5 border-t border-blue-100">
                      <span className="w-24 shrink-0 font-bold text-blue-800">Storage</span>
                      <span className="text-blue-400">:</span>
                      <span className="font-bold text-slate-950">
                        {selectedBookingDetails.fullSpecs.storage}
                      </span>
                    </div>
                  </div>

                  {/* Complete Real Specifications Sheet */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-xs">
                    {(
                      [
                        ['Brand', selectedBookingDetails.fullSpecs.brand],
                        ['Model', selectedBookingDetails.fullSpecs.model],
                        ['Color', selectedBookingDetails.fullSpecs.color],
                        ['Display', selectedBookingDetails.fullSpecs.display],
                        ['Processor', selectedBookingDetails.fullSpecs.processor],
                        ['Rear Camera', selectedBookingDetails.fullSpecs.rearCamera],
                        ['Front Camera', selectedBookingDetails.fullSpecs.frontCamera],
                        ['Battery', selectedBookingDetails.fullSpecs.battery],
                        ['Network', selectedBookingDetails.fullSpecs.network],
                        ['OS', selectedBookingDetails.fullSpecs.os],
                        ['Fingerprint', selectedBookingDetails.fullSpecs.fingerprintSensor],
                        ['Water & Dust', selectedBookingDetails.fullSpecs.waterDustResistance],
                        ['Other Features', selectedBookingDetails.fullSpecs.otherFeatures],
                      ] as const
                    ).map(([label, value]) => (
                      <div
                        key={label}
                        className={label === 'Other Features' ? 'sm:col-span-2 flex items-start gap-2' : 'flex items-start gap-2'}
                      >
                        <span className="w-24 shrink-0 text-slate-500 font-medium">{label}</span>
                        <span className="text-slate-400">:</span>
                        <span className="font-semibold text-slate-900 break-words">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Customer / User & Slot Details */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                <h4 className="font-display font-bold text-sm text-slate-900">
                  Customer & Booking Schedule
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-start gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <UserIcon className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-slate-400 block">Customer Name</span>
                      <span className="font-semibold text-slate-900 text-sm">
                        {selectedBookingDetails.customerName}
                      </span>
                      {selectedBookingDetails.accountEmail && (
                        <span className="block text-[11px] text-slate-500 truncate mt-0.5">
                          {selectedBookingDetails.accountEmail}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <PhoneIcon className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-slate-400 block">Mobile Number</span>
                      <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                        {selectedBookingDetails.mobileNumber}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <Calendar className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-slate-400 block">Booking Date</span>
                      <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                        {formatDisplayDate(selectedBookingDetails.bookingDate)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-slate-400 block">Booking Time</span>
                      <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                        {selectedBookingDetails.bookingTime}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedBookingId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handlePrintBookingDetails(selectedBookingDetails.booking.id)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print Details
                </button>
              </div>

              {selectedBookingDetails.booking.status !== 'Cancelled' && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedBookingDetails.booking.status !== 'Confirm Booking' && (
                    <button
                      type="button"
                      disabled={updatingBookingId === selectedBookingDetails.booking.id}
                      onClick={() =>
                        handleBookingDecision(selectedBookingDetails.booking.id, 'Confirm Booking')
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      Confirm Booking
                    </button>
                  )}
                  {selectedBookingDetails.booking.status !== 'Out of Stock' && (
                    <button
                      type="button"
                      disabled={updatingBookingId === selectedBookingDetails.booking.id}
                      onClick={() =>
                        handleBookingDecision(
                          selectedBookingDetails.booking.id,
                          'Out of Stock'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <AlertCircle className="w-4 h-4" />
                      Out of Stock
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable A4 Professional Booking Slip Portal */}
      {printBookingDetails &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="gurudev-print-sheet" className="hidden bg-white text-slate-900 p-6">
            <div className="max-w-3xl mx-auto border border-slate-300 rounded-2xl p-6 bg-white">
              {/* Store Letterhead */}
              <div className="flex items-center justify-between gap-4 pb-4 border-b-2 border-[#09205E]">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-200 bg-white shrink-0 flex items-center justify-center">
                    <img
                      src="/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.webp"
                      alt="Gurudev Mobile Store Logo"
                      width={48}
                      height={48}
                      decoding="async"
                      className="w-full h-full object-cover object-center scale-[1.46]"
                    />
                  </div>
                  <div>
                    <h1 className="font-display font-extrabold text-2xl text-[#09205E] leading-tight">
                      Gurudev Mobile Store
                    </h1>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Official Booking Confirmation &amp; Specification Slip · Helpline: +91 79877 86097
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Booking ID
                  </p>
                  <p className="font-mono text-xs font-bold text-slate-900">
                    #{printBookingDetails.booking.id}
                  </p>
                </div>
              </div>

              {/* Body: Details on Left + Phone Image on Right */}
              <div className="mt-6 flex items-start justify-between gap-6">
                <div className="flex-1 min-w-0">
                  <dl className="grid grid-cols-[150px_1fr] gap-y-2.5 gap-x-3 text-sm">
                    <dt className="font-bold text-slate-900">Customer Name:</dt>
                    <dd className="font-semibold text-slate-900">
                      {printBookingDetails.customerName}
                    </dd>

                    <dt className="font-bold text-slate-900">Customer Mobile:</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                      {printBookingDetails.mobileNumber}
                    </dd>

                    <dt className="font-bold text-slate-900">Phone Model:</dt>
                    <dd className="font-semibold text-slate-900">
                      {printBookingDetails.modelName}
                    </dd>

                    <dt className="font-bold text-slate-900">Brand:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.brand}
                    </dd>

                    <dt className="font-bold text-slate-900">Store Price:</dt>
                    <dd className="font-mono font-bold text-blue-700 tabular-nums">
                      {formatINR(printBookingDetails.price)}
                    </dd>

                    <dt className="font-bold text-slate-900">RAM:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.ram}
                    </dd>

                    <dt className="font-bold text-slate-900">Storage:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.storage}
                    </dd>

                    <dt className="font-bold text-slate-900">Display:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.display}
                    </dd>

                    <dt className="font-bold text-slate-900">Battery:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.battery}
                    </dd>

                    <dt className="font-bold text-slate-900">Color:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.color}
                    </dd>

                    <dt className="font-bold text-slate-900">Processor:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.processor}
                    </dd>

                    <dt className="font-bold text-slate-900">Camera:</dt>
                    <dd className="text-slate-800">
                      {printBookingDetails.fullSpecs.rearCamera}
                    </dd>
                  </dl>

                  <div className="border-t border-slate-200 my-4" />

                  <dl className="grid grid-cols-[150px_1fr] gap-y-2.5 gap-x-3 text-sm items-center">
                    <dt className="font-bold text-slate-900">Booking Date:</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatReadableBookingDate(printBookingDetails.bookingDate)}
                      {printBookingDetails.bookingTime
                        ? ` · ${printBookingDetails.bookingTime}`
                        : ''}
                    </dd>

                    <dt className="font-bold text-slate-900">Booking Status:</dt>
                    <dd>
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                          printBookingDetails.booking.status === 'Confirm Booking'
                            ? 'bg-emerald-500 text-white'
                            : printBookingDetails.booking.status === 'Out of Stock' ||
                              printBookingDetails.booking.status === 'Rejected'
                            ? 'bg-red-600 text-white'
                            : printBookingDetails.booking.status === 'Cancelled'
                            ? 'bg-slate-500 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {printBookingDetails.booking.status}
                      </span>
                    </dd>
                  </dl>
                </div>

                <div className="w-52 shrink-0">
                  <PhoneStudioImage
                    src={printBookingDetails.imageUrl}
                    alt={printBookingDetails.phoneName}
                    containerClassName="w-52 h-60 rounded-2xl bg-slate-50 border border-slate-200 p-3"
                    iconSizeClass="w-12 h-12"
                    showFallbackTitle={false}
                  />
                </div>
              </div>

              <div className="mt-6 pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span>In-Store Pickup Reservation · Pay directly at Gurudev Mobile Store</span>
                <span>Printed: {new Date().toLocaleDateString('en-IN')}</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
