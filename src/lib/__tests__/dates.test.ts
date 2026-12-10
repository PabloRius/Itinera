import { describe, expect, it } from 'vitest';
import { dayRange, fromDayKey, moveToDay, toDayKey, tripDays } from '@/lib/trips/dates';

describe('fechas a mano', () => {
  it('convierte día ↔ clave y rechaza fechas imposibles', () => {
    const t = new Date(2019, 4, 18, 11, 20).getTime();
    expect(toDayKey(t)).toBe('2019-05-18');
    expect(fromDayKey('2019-05-18')).toBe(new Date(2019, 4, 18).getTime());
    expect(fromDayKey('2019-02-30')).toBeNull();
    expect(fromDayKey('18/05/2019')).toBeNull();
  });

  it('cuenta días de calendario', () => {
    expect(tripDays(new Date(2019, 4, 18, 23).getTime(), new Date(2019, 4, 19, 1).getTime())).toBe(2);
    expect(tripDays(new Date(2019, 4, 18, 9).getTime(), new Date(2019, 4, 18, 20).getTime())).toBe(1);
    const r = dayRange('2019-05-18', '2019-05-20')!;
    expect(tripDays(r.startAt, r.endAt)).toBe(3);
  });

  it('ordena el rango aunque se pongan al revés', () => {
    const r = dayRange('2019-05-20', '2019-05-18')!;
    expect(toDayKey(r.startAt)).toBe('2019-05-18');
    expect(toDayKey(r.endAt)).toBe('2019-05-20');
  });

  it('cambiar el día de una foto conserva la hora', () => {
    const t = new Date(2019, 4, 18, 11, 20).getTime();
    expect(new Date(moveToDay(t, '2020-01-02')!)).toEqual(new Date(2020, 0, 2, 11, 20));
    expect(new Date(moveToDay(null, '2020-01-02')!).getHours()).toBe(12);
  });
});
