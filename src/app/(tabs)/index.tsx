import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import TravelMap from '@/components/travel-map';
import { useAuth } from '@/lib/auth';
import { useLibrary } from '@/lib/library';
import { nf, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

export default function MapScreen() {
  const { data } = useLibrary();
  const { mode: authMode } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'heat' | 'countries'>('heat');
  const { stats, trips, countries } = data;

  return (
    <View style={styles.root}>
      <TravelMap
        heat={data.heat}
        visited={countries.map((c) => c.code)}
        mode={mode}
        topInset={200}
        dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }}
      />

      <View style={[styles.overlay, { top: insets.top + space.lg }]} pointerEvents="box-none">
        <View style={styles.card}>
          <View style={styles.titleRow}>
            <T v="title">Vuestro mapa</T>
            {authMode === 'demo' && (
              <View style={styles.badge}>
                <T v="label" style={{ color: color.accent }}>
                  Ejemplo
                </T>
              </View>
            )}
          </View>
          <View style={styles.stats}>
            <Figure value={countries.length} label={countries.length === 1 ? 'país' : 'países'} />
            <Figure value={trips.length} label={trips.length === 1 ? 'viaje' : 'viajes'} />
            <Figure value={stats.geo} label="fotos con lugar" />
          </View>
          <View style={styles.segment}>
            <Segment label="Por fotos" active={mode === 'heat'} onPress={() => setMode('heat')} />
            <Segment label="Por países" active={mode === 'countries'} onPress={() => setMode('countries')} />
          </View>
        </View>
      </View>
    </View>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flexShrink: 1 }}>
      <T v="heading" style={{ fontSize: 26, lineHeight: 30 }}>
        {nf.format(value)}
      </T>
      <T v="small">{label}</T>
    </View>
  );
}

function Segment({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.segmentItem, active && styles.segmentActive]}>
      <T v="small" style={[{ fontWeight: '600', textAlign: 'center' }, active && { color: color.surface }]}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.mapSea },
  overlay: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'flex-start' },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    boxShadow: '0 8px 30px rgba(31, 43, 41, 0.10)',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  badge: { backgroundColor: color.accentSoft, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  stats: { flexDirection: 'row', gap: space.xl },
  segment: { flexDirection: 'row', backgroundColor: color.paper, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.pill },
  segmentActive: { backgroundColor: color.ink },
});
