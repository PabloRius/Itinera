/** Puntos con fecha y lugar, en cualquier orden. */
type Stop = { lat: number; lon: number; t: number };

/** Distancia por debajo de la cual dos paradas seguidas se consideran el mismo sitio (grados, ~30 m). */
const SAME_SPOT = 0.0003;

/**
 * Recorrido del viaje: las fotos por orden de fecha como [lon, lat], quitando las
 * repetidas seguidas en el mismo sitio. Menos de dos paradas → sin recorrido.
 */
export function tripRoute(stops: Stop[]): [number, number][] {
  const out: [number, number][] = [];
  for (const s of [...stops].sort((a, b) => a.t - b.t)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - s.lon) < SAME_SPOT && Math.abs(last[1] - s.lat) < SAME_SPOT) continue;
    out.push([s.lon, s.lat]);
  }
  return out.length > 1 ? out : [];
}
