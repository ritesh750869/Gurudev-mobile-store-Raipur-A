import type { Banner, PhoneBrand } from '../types/store';

export interface StoreBrandTile {
  name: string;
  filterKey: string;
  mark: string;
  accentColor: string;
  defaultColors?: string;
}

export const ALL_BRAND_TILES: StoreBrandTile[] = [
  { name: 'Apple', filterKey: 'Apple', mark: 'Apple', accentColor: '#111827', defaultColors: 'Blue Titanium, Black Titanium, Natural Titanium, White Titanium' },
  { name: 'Samsung', filterKey: 'Samsung', mark: 'SAMSUNG', accentColor: '#1428A0', defaultColors: 'Onyx Black, Marble Gray, Cobalt Violet, Amber Yellow' },
  { name: 'Google', filterKey: 'Google', mark: 'G', accentColor: '#2563EB', defaultColors: 'Obsidian, Porcelain, Peony, Wintergreen' },
  { name: 'OnePlus', filterKey: 'OnePlus', mark: '1+', accentColor: '#E11D48', defaultColors: 'Astral Emerald, Nebula Noir, Midnight Ocean' },
  { name: 'Xiaomi', filterKey: 'Xiaomi', mark: 'mi', accentColor: '#EA580C', defaultColors: 'Black, Jade Green, White' },
  { name: 'realme', filterKey: 'realme', mark: 'realme', accentColor: '#CA8A04', defaultColors: 'Monet Purple, Emerald Green, Obsidian Black' },
  { name: 'vivo', filterKey: 'vivo', mark: 'vivo', accentColor: '#2563EB', defaultColors: 'Titanium Grey, Noble Black, Sapphire Blue' },
  { name: 'Oppo', filterKey: 'Oppo', mark: 'oppo', accentColor: '#059669', defaultColors: 'Pearl White, Luminous Blue, Space Black' },
  { name: 'Redmi', filterKey: 'Redmi', mark: 'Redmi', accentColor: '#EA580C', defaultColors: 'Midnight Black, Glacier Blue, Mint Green' },
  { name: 'Motorola', filterKey: 'Motorola', mark: 'M', accentColor: '#1D4ED8', defaultColors: 'Koala Grey, Marshmallow Blue, Charcoal' },
  { name: 'iQOO', filterKey: 'iQOO', mark: 'iQOO', accentColor: '#111827', defaultColors: 'Moonknight Titanium, Raging Blue, Alpha' },
  { name: 'POCO', filterKey: 'POCO', mark: 'POCO', accentColor: '#B45309', defaultColors: 'Power Black, POCO Yellow, Cool Blue' },
  { name: 'TECNO', filterKey: 'TECNO', mark: 'TECNO', accentColor: '#0284C7', defaultColors: 'Obsidian Black, Glacier White, Emerald Green' },
  { name: 'itel', filterKey: 'itel', mark: 'itel', accentColor: '#DC2626', defaultColors: 'Starry Black, Ice Blue, Field Green' },
  { name: 'LAVA', filterKey: 'LAVA', mark: 'LAVA', accentColor: '#E11D48', defaultColors: 'Glass Viridian, Glass Iron, Lunar White' },
  { name: 'Micromax', filterKey: 'Micromax', mark: 'Micromax', accentColor: '#EA580C', defaultColors: 'Black, Blue, Silver' },
  { name: 'ASUS', filterKey: 'ASUS', mark: 'ASUS', accentColor: '#1E3A8A', defaultColors: 'Phantom Black, Storm Grey, Eternal Blue' },
  { name: 'Panasonic', filterKey: 'Panasonic', mark: 'Panasonic', accentColor: '#1D4ED8', defaultColors: 'Black, Champagne Gold, Dark Blue' },
  { name: 'Infinix', filterKey: 'Infinix', mark: 'Infinix', accentColor: '#0F172A', defaultColors: 'Sleek Black, Titanium Grey, Racing Blue' },
  { name: 'Nothing', filterKey: 'Nothing', mark: 'NOTHING', accentColor: '#18181B', defaultColors: 'Black, White, Milk' },
];

export const DEFAULT_PHONE_BRANDS: PhoneBrand[] = ALL_BRAND_TILES.map((tile, index) => ({
  id: `brand-${tile.filterKey.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name: tile.name,
  mark: tile.mark,
  accentColor: tile.accentColor,
  colors: tile.defaultColors || 'Black, Silver, Blue',
  active: true,
  sortOrder: index,
}));

export const DEFAULT_BANNERS: Banner[] = [
  {
    id: 'banner-iphone-16-pro',
    title: 'iPhone 16 Pro',
    subtitle: 'More Power. More Possibilities.',
    description:
      'Discover the latest iPhone with advanced camera, longer battery life and a stunning design.',
    ctaLabel: 'Book Now',
    brandTag: 'Apple',
    targetBrand: 'Apple',
    imageUrl: '/assets/aistudio/file_0000000092a88211a97f573b77daac68_3ffdf2e3.webp',
    active: true,
    sortOrder: 0,
  },
  {
    id: 'banner-iqoo-neo-10r',
    title: 'iQOO Neo 10R 5G',
    subtitle: 'Power. Speed. Next Level.',
    description:
      'Snapdragon 8s Gen 3, 1.5K 144Hz AMOLED Display, 6400mAh Battery and 50MP Sony Camera.',
    ctaLabel: 'Book Now',
    brandTag: 'iQOO',
    targetBrand: 'iQOO',
    imageUrl: '/assets/aistudio/file_00000000e4b8820885d29fec9f8a9bbf_0e9829ed.webp',
    active: true,
    sortOrder: 1,
  },
];
