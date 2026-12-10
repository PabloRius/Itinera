/**
 * Fotos reducidas en memoria, indexadas por su URL `blob:`.
 *
 * La CSP de la web (`connect-src`) no permite `fetch('blob:…')`, así que para subirlas
 * guardamos el Blob original y lo leemos directamente.
 */
const blobs = new Map<string, Blob>();

export function keepBlob(blob: Blob): string {
  const uri = URL.createObjectURL(blob);
  blobs.set(uri, blob);
  return uri;
}

export function getBlob(uri: string): Blob | undefined {
  return blobs.get(uri);
}
