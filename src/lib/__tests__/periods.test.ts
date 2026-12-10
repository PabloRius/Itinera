import { describe, expect, it } from 'vitest';
import { inPeriod, periodsFor } from '@/lib/trips/periods';

const at = (y: number, m = 5) => new Date(y, m, 15).getTime();

describe('periodos del filtro', () => {
  it('sin fotos o un solo año: no hay filtro', () => {
    expect(periodsFor(null, null)).toEqual([]);
    expect(periodsFor(at(2019, 1), at(2019, 10))).toEqual([]);
  });
  it('pocos años: año a año', () => {
    expect(periodsFor(at(2017), at(2023)).map((p) => p.label)).toEqual(['2017', '2018', '2019', '2020', '2021', '2022', '2023']);
  });
  it('muchos años: por décadas', () => {
    expect(periodsFor(at(1984), at(2023)).map((p) => p.label)).toEqual(['Años 80', 'Años 90', '2000–2009', '2010–2019', '2020–2029']);
  });
  it('los límites incluyen el año entero', () => {
    const [p80] = periodsFor(at(1984), at(2023));
    expect(inPeriod(new Date(1980, 0, 1).getTime(), p80)).toBe(true);
    expect(inPeriod(new Date(1989, 11, 31, 23, 59).getTime(), p80)).toBe(true);
    expect(inPeriod(new Date(1990, 0, 1).getTime(), p80)).toBe(false);
    expect(inPeriod(at(1950), null)).toBe(true);
  });
});
