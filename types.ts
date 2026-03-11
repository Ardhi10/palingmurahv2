
export type ShiftData = {
  shift1: number;
  shift2: number;
};

export type DaySales = {
  kamis: ShiftData;
  jumat: ShiftData;
  sabtu: ShiftData;
  minggu: ShiftData;
  senin: ShiftData;
  selasa: ShiftData;
  rabu: ShiftData;
};

export interface BrandSalesRecord {
  id: string; // ID unik untuk stabilitas list
  brand: string;
  target: number;
  sales: DaySales;
}

export interface DashboardState {
  storeName: string;
  period: string;
  records: BrandSalesRecord[];
}

export enum Days {
  KAMIS = 'kamis',
  JUMAT = 'jumat',
  SABTU = 'sabtu',
  MINGGU = 'minggu',
  SENIN = 'senin',
  SELASA = 'selasa',
  RABU = 'rabu'
}
