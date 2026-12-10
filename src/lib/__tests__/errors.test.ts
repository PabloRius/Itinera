import { describe, expect, it } from 'vitest';
import { errorText } from '@/lib/errors';

describe('errorText', () => {
  it('lee el mensaje de los errores de Supabase (no son Error)', () => {
    expect(errorText({ message: 'duplicate key', code: '23505' })).toBe('duplicate key');
    expect(errorText(new Error('vaya'))).toBe('vaya');
  });
  it('explica que falta una migración', () => {
    const t = errorText({ code: 'PGRST204', message: "Could not find the 'manual_dates' column of 'trips' in the schema cache" });
    expect(t).toMatch(/migración/);
    expect(t).toMatch(/manual_dates/);
  });
  it('nunca devuelve [object Object]', () => {
    expect(errorText({ foo: 1 })).toBe('{"foo":1}');
  });
});
