import type { PhotoMeta } from '@/lib/types';

export type ScanProgress = {
  /** Archivos o fotos revisados. */
  scanned: number;
  total: number;
  /** Con fecha (las que se guardan). */
  dated: number;
  withGps: number;
};

export type ScanOptions = {
  lookupCountry: (lat: number, lon: number) => string | null;
  onProgress: (p: ScanProgress) => void;
  /** Se llama con lotes de fotos ya procesadas, para ir guardándolas sin esperar al final. */
  onBatch: (photos: PhotoMeta[]) => Promise<void>;
  signal: AbortSignal;
};

/** Origen ya elegido por la usuaria, listo para escanear. */
export type PickedSource = {
  label: string;
  total: number;
  scan(opts: ScanOptions): Promise<ScanProgress>;
};

export const BATCH_SIZE = 1000;
