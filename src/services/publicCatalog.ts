import firebaseConfig from '../../firebase-applet-config.json';
import type { Banner, Phone, PhoneBrand, PhoneSpecs } from '../types/store';
import { sortStorefrontPhones } from '../utils/bookingLogic';
import { getActiveDeviceLogin } from '../utils/security';

const PUBLIC_CATALOG_CACHE_KEY = 'gms_public_catalog_cache_v1';
const REST_QUERY_ENDPOINT = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

interface FirestoreRunQueryItem {
  document?: FirestoreRestDoc;
}

export interface PublicStorefrontSnapshot {
  banners: Banner[];
  hasRemoteBanners: boolean;
  brands: PhoneBrand[];
  hasRemoteBrands: boolean;
  phones: Phone[];
  hasRemoteCatalog: boolean;
}

export interface CachedStorefrontMeta {
  banners?: Banner[];
  brands?: PhoneBrand[];
  phoneCount?: number;
}

function readString(fields: Record<string, FirestoreValue>, key: string, fallback = ''): string {
  const v = fields[key]?.stringValue;
  return typeof v === 'string' ? v : fallback;
}

function readBoolean(fields: Record<string, FirestoreValue>, key: string, fallback = false): boolean {
  const v = fields[key]?.booleanValue;
  return typeof v === 'boolean' ? v : fallback;
}

function readNumber(fields: Record<string, FirestoreValue>, key: string, fallback = 0): number {
  const raw = fields[key];
  if (!raw) return fallback;
  if (typeof raw.doubleValue === 'number' && Number.isFinite(raw.doubleValue)) {
    return raw.doubleValue;
  }
  if (raw.integerValue !== undefined) {
    const parsed = Number(raw.integerValue);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function readTimestampMs(fields: Record<string, FirestoreValue>, key: string): number | undefined {
  const raw = fields[key]?.timestampValue;
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : undefined;
}

function mapRestBanner(doc: FirestoreRestDoc): Banner {
  const f = doc.fields || {};
  const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
  return {
    id: readString(f, 'id', fallbackId),
    title: readString(f, 'title'),
    subtitle: readString(f, 'subtitle'),
    description: readString(f, 'description'),
    ctaLabel: readString(f, 'ctaLabel', 'Book Now'),
    brandTag: readString(f, 'brandTag'),
    targetBrand: readString(f, 'targetBrand'),
    imageUrl: readString(f, 'imageUrl'),
    active: readBoolean(f, 'active', true),
    sortOrder: readNumber(f, 'sortOrder', 0),
    createdAtMs: readTimestampMs(f, 'createdAt'),
    updatedAtMs: readTimestampMs(f, 'updatedAt'),
  };
}

function mapRestBrand(doc: FirestoreRestDoc): PhoneBrand {
  const f = doc.fields || {};
  const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
  const name = readString(f, 'name');
  return {
    id: readString(f, 'id', fallbackId),
    name,
    mark: readString(f, 'mark', name),
    accentColor: readString(f, 'accentColor', '#0B4FDE'),
    colors: readString(f, 'colors'),
    active: readBoolean(f, 'active', true),
    sortOrder: readNumber(f, 'sortOrder', 0),
    createdAtMs: readTimestampMs(f, 'createdAt'),
    updatedAtMs: readTimestampMs(f, 'updatedAt'),
  };
}

function mapRestPhone(doc: FirestoreRestDoc): Phone {
  const f = doc.fields || {};
  const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
  const sf = f.specs?.mapValue?.fields || {};
  const specs: PhoneSpecs = {
    display: readString(sf, 'display'),
    processor: readString(sf, 'processor'),
    ramStorage: readString(sf, 'ramStorage'),
    camera: readString(sf, 'camera'),
    frontCamera: readString(sf, 'frontCamera'),
    battery: readString(sf, 'battery'),
    network: readString(sf, 'network'),
    os: readString(sf, 'os'),
    color: readString(sf, 'color'),
    fingerprintSensor: readString(sf, 'fingerprintSensor'),
    waterDustResistance: readString(sf, 'waterDustResistance'),
    otherFeatures: readString(sf, 'otherFeatures'),
  };
  const statusRaw = readString(f, 'status', 'Available');
  return {
    id: readString(f, 'id', fallbackId),
    name: readString(f, 'name'),
    brand: readString(f, 'brand'),
    price: readNumber(f, 'price', 0),
    imageUrl: readString(f, 'imageUrl'),
    status: statusRaw === 'Out of Stock' ? 'Out of Stock' : 'Available',
    published: readBoolean(f, 'published', true),
    featured: readBoolean(f, 'featured', false),
    specs,
    createdAtMs: readTimestampMs(f, 'createdAt'),
    updatedAtMs: readTimestampMs(f, 'updatedAt'),
  };
}

async function runPublicBooleanQuery(
  collectionId: string,
  fieldPath: string,
  limitCount: number
): Promise<FirestoreRestDoc[] | null> {
  const requestBody = JSON.stringify({
    structuredQuery: {
      from: [{ collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath },
          op: 'EQUAL',
          value: { booleanValue: true },
        },
      },
      limit: limitCount,
    },
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(REST_QUERY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody,
      });
      if (!response.ok) {
        if (attempt === 0) continue;
        return null;
      }
      const payload = (await response.json()) as FirestoreRunQueryItem[];
      if (!Array.isArray(payload)) return null;
      return payload
        .filter((item): item is { document: FirestoreRestDoc } => Boolean(item?.document))
        .map((item) => item.document);
    } catch {
      if (attempt === 0) continue;
      return null;
    }
  }
  return null;
}

export function readCachedStorefrontMeta(): CachedStorefrontMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedStorefrontMeta;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCachedStorefrontMeta(meta: CachedStorefrontMeta): void {
  if (typeof window === 'undefined') return;
  try {
    // Only cache small non-data-URL banners & brands so localStorage stays tiny
    const safeBanners = meta.banners?.filter(
      (b) => !b.imageUrl.startsWith('data:') || b.imageUrl.length < 4000
    );
    window.localStorage.setItem(
      PUBLIC_CATALOG_CACHE_KEY,
      JSON.stringify({
        banners: safeBanners && safeBanners.length > 0 ? safeBanners : undefined,
        brands: meta.brands && meta.brands.length > 0 ? meta.brands : undefined,
        phoneCount: meta.phoneCount,
      })
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function fetchPublicStorefrontSnapshot(): Promise<PublicStorefrontSnapshot | null> {
  const [bannerDocs, brandDocs, phoneDocs] = await Promise.all([
    runPublicBooleanQuery('banners', 'active', 50),
    runPublicBooleanQuery('phone_brands', 'active', 100),
    runPublicBooleanQuery('phones', 'published', 500),
  ]);

  if (!bannerDocs && !brandDocs && !phoneDocs) {
    return null;
  }

  const banners = (bannerDocs || [])
    .map(mapRestBanner)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));

  const brands = (brandDocs || [])
    .map(mapRestBrand)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  const phones = sortStorefrontPhones((phoneDocs || []).map(mapRestPhone));

  writeCachedStorefrontMeta({
    banners: banners.length > 0 ? banners : undefined,
    brands: brands.length > 0 ? brands : undefined,
    phoneCount: phones.length > 0 ? phones.length : undefined,
  });

  return {
    banners,
    hasRemoteBanners: bannerDocs !== null && banners.length > 0,
    brands,
    hasRemoteBrands: brandDocs !== null && brands.length > 0,
    phones,
    hasRemoteCatalog: phoneDocs !== null && phones.length > 0,
  };
}

/**
 * Checks whether the current browser likely has a persisted Firebase Auth session
 * without downloading the full Firebase Auth SDK first.
 */
export async function hasPersistedFirebaseSessionHint(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (getActiveDeviceLogin()) return true;

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('firebase:authUser:')) {
        return true;
      }
    }
  } catch {
    // Ignore storage restrictions
  }

  try {
    if (
      typeof indexedDB !== 'undefined' &&
      typeof indexedDB.databases === 'function'
    ) {
      const dbs = await indexedDB.databases();
      if (dbs.some((d) => d.name === 'firebaseLocalStorageDb')) {
        return true;
      }
    }
  } catch {
    // Ignore IndexedDB enumeration restrictions
  }

  return false;
}
