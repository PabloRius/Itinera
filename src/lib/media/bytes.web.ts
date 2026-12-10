import { getBlob } from './blob-store.web';

/** Bytes de una foto reducida (blob:) para subirla. Sin fetch: la CSP no lo permite con blob:. */
export async function readImageBytes(uri: string): Promise<ArrayBuffer> {
  const blob = getBlob(uri);
  if (!blob) throw new Error('La foto ya no está en memoria. Vuelve a elegirla.');
  return blob.arrayBuffer();
}
