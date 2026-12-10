import type { PhotoMeta } from '@/lib/types';

/** Biblioteca inventada para el modo demo: casa en Madrid y ~25 años de viajes. */
const PLACES: { lat: number; lon: number; c: string }[] = [
  { lat: 41.9028, lon: 12.4964, c: 'IT' }, // Roma
  { lat: 43.7696, lon: 11.2558, c: 'IT' }, // Florencia
  { lat: 45.4408, lon: 12.3155, c: 'IT' }, // Venecia
  { lat: 48.8566, lon: 2.3522, c: 'FR' }, // París
  { lat: 43.2965, lon: 5.3698, c: 'FR' }, // Marsella
  { lat: 38.7223, lon: -9.1393, c: 'PT' }, // Lisboa
  { lat: 41.1579, lon: -8.6291, c: 'PT' }, // Oporto
  { lat: 37.9838, lon: 23.7275, c: 'GR' }, // Atenas
  { lat: 36.3932, lon: 25.4615, c: 'GR' }, // Santorini
  { lat: 52.3676, lon: 4.9041, c: 'NL' }, // Ámsterdam
  { lat: 51.5072, lon: -0.1276, c: 'GB' }, // Londres
  { lat: 55.9533, lon: -3.1883, c: 'GB' }, // Edimburgo
  { lat: 50.0755, lon: 14.4378, c: 'CZ' }, // Praga
  { lat: 48.2082, lon: 16.3738, c: 'AT' }, // Viena
  { lat: 47.4979, lon: 19.0402, c: 'HU' }, // Budapest
  { lat: 31.6295, lon: -7.9811, c: 'MA' }, // Marrakech
  { lat: 30.0444, lon: 31.2357, c: 'EG' }, // El Cairo
  { lat: 40.7128, lon: -74.006, c: 'US' }, // Nueva York
  { lat: 19.4326, lon: -99.1332, c: 'MX' }, // Ciudad de México
  { lat: -13.1631, lon: -72.545, c: 'PE' }, // Machu Picchu
  { lat: 35.6762, lon: 139.6503, c: 'JP' }, // Tokio
  { lat: 34.9858, lon: 135.7588, c: 'JP' }, // Kioto
  { lat: 37.3891, lon: -5.9845, c: 'ES' }, // Sevilla
  { lat: 42.8782, lon: -8.5448, c: 'ES' }, // Santiago
  { lat: 39.5696, lon: 2.6502, c: 'ES' }, // Palma
];

const HOME = { lat: 40.4168, lon: -3.7038 };
const DAY = 86_400_000;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDemoPhotos(): PhotoMeta[] {
  const r = rng(42);
  const out: PhotoMeta[] = [];
  let n = 0;
  const push = (t: number, lat: number, lon: number, c: string | null, gps = true) =>
    out.push({ sourceKey: `demo${n++}`, source: 'file', takenAt: t, lat: gps ? lat : null, lon: gps ? lon : null, country: gps ? c : null });

  const start = Date.UTC(2001, 2, 1);
  const end = Date.UTC(2026, 9, 1);
  // Vida diaria en casa: alguna foto cada pocos días.
  for (let t = start; t < end; t += DAY * (1 + Math.floor(r() * 6))) {
    push(t + 12 * 3_600_000, HOME.lat + (r() - 0.5) * 0.08, HOME.lon + (r() - 0.5) * 0.08, 'ES');
  }
  // Viajes: 2–3 al año, 1–3 destinos cercanos entre sí.
  for (let y = 2001; y <= 2026; y++) {
    const trips = 2 + Math.floor(r() * 2);
    for (let k = 0; k < trips; k++) {
      const t0 = Date.UTC(y, Math.floor(r() * 11), 1 + Math.floor(r() * 25));
      if (t0 > end) continue;
      const first = Math.floor(r() * PLACES.length);
      const stops = [PLACES[first], ...PLACES.filter((p) => p.c === PLACES[first].c && p !== PLACES[first]).slice(0, Math.floor(r() * 2))];
      let t = t0;
      for (const stop of stops) {
        const days = 2 + Math.floor(r() * 4);
        for (let d = 0; d < days; d++, t += DAY) {
          const shots = 5 + Math.floor(r() * 30);
          for (let s = 0; s < shots; s++) {
            // Antes de 2008, cámara sin GPS la mitad de las veces.
            const gps = y >= 2008 || r() < 0.5;
            push(t + (9 + r() * 12) * 3_600_000, stop.lat + (r() - 0.5) * 0.06, stop.lon + (r() - 0.5) * 0.06, stop.c, gps);
          }
        }
      }
    }
  }
  return out;
}
