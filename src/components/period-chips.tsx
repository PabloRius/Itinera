import { Pressable, ScrollView, StyleSheet } from 'react-native';

import type { Period } from '@/lib/trips/periods';
import { T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

/** Fila de botones «Todo · Años 80 · Años 90…» para filtrar el mapa por fechas. */
export function PeriodChips({ periods, value, onChange }: { periods: Period[]; value: string | null; onChange: (key: string | null) => void }) {
  if (periods.length === 0) return null;
  const chips = [{ key: null as string | null, label: 'Todo' }, ...periods.map((p) => ({ key: p.key as string | null, label: p.label }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips.map((c) => {
        const active = c.key === value;
        return (
          <Pressable
            key={c.key ?? 'all'}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(c.key)}
            style={[styles.chip, active && styles.chipActive]}>
            <T v="small" style={[styles.text, active && { color: color.surface }]}>
              {c.label}
            </T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm, paddingVertical: 2 },
  chip: { paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  chipActive: { backgroundColor: color.sea, borderColor: color.sea },
  text: { fontWeight: '600', color: color.ink },
});
