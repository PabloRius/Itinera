import { Platform } from 'react-native';

/**
 * Buscador de lugares de OpenStreetMap (Nominatim). Gratis, con normas de uso:
 * como mucho 1 petición por segundo y nada de autocompletar mientras se escribe.
 * Por eso solo se llama al pulsar «Buscar» o al guardar un viaje.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
const BASE = 'https://nominatim.openstreetmap.org';

let last = 0;
async function politeFetch(url: string): Promise<unknown> {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const res = await fetch(url, {
    // En web el navegador manda su Referer (no se puede cambiar el User-Agent).
    headers: Platform.OS === 'web' ? { 'Accept-Language': 'es' } : { 'Accept-Language': 'es', 'User-Agent': 'Itinera/0.1 (app familiar de viajes)' },
  });
  if (!res.ok) throw new Error(`El buscador de lugares respondió ${res.status}`);
  return res.json();
}

export type PlaceResult = { name: string; detail: string; lat: number; lon: number };

type NominatimItem = {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
};

export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = (await politeFetch(`${BASE}/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`)) as NominatimItem[];
  return data.map((d) => {
    const parts = d.display_name.split(', ');
    return {
      name: d.name || parts[0],
      detail: parts.slice(1, 4).join(', '),
      lat: Number(d.lat),
      lon: Number(d.lon),
    };
  });
}

/**
 * Nombre corto de un sitio (pueblo, comarca…) para proponer el título del viaje. Prueba con
 * varias fotos porque una hecha desde la playa puede caer en el mar y no tener pueblo.
 */
export async function placeName(points: { lat: number; lon: number }[]): Promise<string | null> {
  for (const { lat, lon } of points.slice(0, 3)) {
    try {
      const d = (await politeFetch(`${BASE}/reverse?format=jsonv2&zoom=12&lat=${lat}&lon=${lon}`)) as NominatimItem;
      const a = d.address ?? {};
      const name = a.city || a.town || a.village || a.municipality || a.county;
      if (name) return name;
    } catch {
      // probar con la siguiente
    }
  }
  return null;
}
