type Located = { id: string; takenAt: number; lat: number | null; lon: number | null };

/**
 * Lugar de la foto más cercana en el tiempo a `id` (primero las anteriores): para
 * «mismo sitio que la anterior» al ubicar fotos seguidas hechas en el mismo sitio.
 */
export function previousSpot(items: Located[], id: string): { lat: number; lon: number } | null {
  const me = items.find((i) => i.id === id);
  if (!me) return null;
  const others = items.filter((i) => i.id !== id && i.lat != null && i.lon != null);
  const before = others.filter((i) => i.takenAt <= me.takenAt).sort((a, b) => b.takenAt - a.takenAt)[0];
  const after = others.filter((i) => i.takenAt > me.takenAt).sort((a, b) => a.takenAt - b.takenAt)[0];
  const hit = before ?? after;
  return hit ? { lat: hit.lat!, lon: hit.lon! } : null;
}
