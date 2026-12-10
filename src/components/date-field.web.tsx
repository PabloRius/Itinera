import { StyleSheet, View } from 'react-native';

import { toDayKey } from '@/lib/trips/dates';
import { T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

import type { DateFieldProps } from './date-field';

/** Hoy (al abrir la app): no se pueden elegir fechas futuras. */
const TODAY = toDayKey(Date.now());

/** Selector de día. En la web, el calendario del propio navegador. */
export function DateField({ label, value, onChange }: DateFieldProps) {
  return (
    <View style={styles.row}>
      {label && (
        <T v="body" style={styles.label}>
          {label}
        </T>
      )}
      <input
        type="date"
        value={value}
        max={TODAY}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        style={{
          font: '500 18px system-ui, -apple-system, sans-serif',
          color: color.ink,
          background: color.surface,
          border: `1px solid ${color.line}`,
          borderRadius: radius.md,
          padding: '10px 14px',
          minHeight: 48,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { minWidth: 56 },
});
