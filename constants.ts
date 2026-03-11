
import { BrandSalesRecord, Days } from './types';

// Helper sederhana untuk ID unik
const generateId = () => Math.random().toString(36).substr(2, 9);

export const BRANDS = [
  'Cadbury',
  'Ciptadent',
  'Floridina',
  'Frisian',
  'Indomilk',
  'Mamasuka',
  'Silverqueen',
  'Sunlight',
  'Ultra',
  'Wow'
];

export const PERIOD_OPTIONS = [
  '05–11 Februari 2026',
  '12–18 Februari 2026',
  '19–25 Februari 2026',
  '26 Feb – 04 Mar 2026',
  '05–11 Maret 2026',
  '12–18 Maret 2026'
];

export const DAYS_LIST = [
  Days.KAMIS,
  Days.JUMAT,
  Days.SABTU,
  Days.MINGGU,
  Days.SENIN,
  Days.SELASA,
  Days.RABU
];

export const createEmptyRecord = (brand: string = ''): BrandSalesRecord => ({
  id: generateId(),
  brand,
  target: 0,
  sales: {
    kamis: { shift1: 0, shift2: 0 },
    jumat: { shift1: 0, shift2: 0 },
    sabtu: { shift1: 0, shift2: 0 },
    minggu: { shift1: 0, shift2: 0 },
    senin: { shift1: 0, shift2: 0 },
    selasa: { shift1: 0, shift2: 0 },
    rabu: { shift1: 0, shift2: 0 },
  }
});

// Populate INITIAL_RECORDS with the requested brands
export const INITIAL_RECORDS: BrandSalesRecord[] = BRANDS.map(brand => createEmptyRecord(brand));
