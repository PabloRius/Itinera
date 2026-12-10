/**
 * Fechas «de calendario» en hora local, para poner a mano las fechas de un viaje o de una foto.
 * Formato de intercambio: 'AAAA-MM-DD' (el de <input type="date">).
 */

const pad = (n: number) => String(n).padStart(2, '0');

export function toDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'AAAA-MM-DD' → ms a las 00:00 locales, o null si no es una fecha válida. */
export function fromDayKey(key: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
  return d.getTime();
}

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function endOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

/** Días de calendario que abarca un viaje (mínimo 1), sin errores por cambio de hora. */
export function tripDays(startAt: number, endAt: number): number {
  const a = new Date(startAt);
  const b = new Date(endAt);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(1, Math.round((db - da) / 86_400_000) + 1);
}

/** Cambia el día de una foto conservando su hora (o a mediodía si no la tenía). */
export function moveToDay(takenAt: number | null, dayKey: string): number | null {
  const day = fromDayKey(dayKey);
  if (day == null) return null;
  if (takenAt == null) return day + 12 * 3_600_000;
  const t = new Date(takenAt);
  const d = new Date(day);
  d.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), 0);
  return d.getTime();
}

/** Ordena dos días: si «hasta» queda antes que «desde», se intercambian. */
export function dayRange(fromKey: string, toKey: string): { startAt: number; endAt: number } | null {
  const a = fromDayKey(fromKey);
  const b = fromDayKey(toKey);
  if (a == null || b == null) return null;
  return { startAt: startOfDay(Math.min(a, b)), endAt: endOfDay(Math.max(a, b)) };
}
