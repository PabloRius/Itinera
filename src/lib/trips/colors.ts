/**
 * Colores de viaje: tonos de tinta y tierra que se distinguen entre sí sobre el mapa
 * claro y no se confunden con el calor (arena → vino).
 */
export const TRIP_PALETTE = ['#B9482A', '#2D5F5D', '#6B4C9A', '#C08A1E', '#3F7CAC', '#8A5A44', '#4E8A3E', '#B0447A'] as const;

/**
 * Un color por viaje, estable mientras no cambie el orden: los viajes se recorren por
 * fecha de inicio para que viajes seguidos no compartan color.
 */
export function tripColors(trips: { id: string; startAt: number }[]): Record<string, string> {
  const out: Record<string, string> = {};
  [...trips]
    .sort((a, b) => a.startAt - b.startAt || (a.id < b.id ? -1 : 1))
    .forEach((t, i) => (out[t.id] = TRIP_PALETTE[i % TRIP_PALETTE.length]));
  return out;
}
