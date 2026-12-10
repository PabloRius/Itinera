import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import TravelMap from '@/components/travel-map';
import { countryName } from '@/lib/geo/countries';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import type { HeatPoint } from '@/lib/types';
import { nf, T } from '@/ui/primitives';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, repo } = useLibrary();
  const insets = useSafeAreaInsets();
  const trip = data.trips.find((t) => t.id === id);
  const [heat, setHeat] = useState<HeatPoint[]>([]);

  useEffect(() => {
    if (!trip) return;
    repo.heatBetween(trip.startAt, trip.endAt).then(setHeat).catch(() => setHeat([]));
  }, [repo, trip]);

  const focus = useMemo(() => {
    if (!trip || heat.length === 0) return null;
    const lats = heat.map((h) => h[1]);
    const lons = heat.map((h) => h[0]);
    const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons), 0.05);
    const zoom = Math.max(2, Math.min(11, Math.log2(360 / span) - 0.8));
    return { lat: trip.centerLat, lon: trip.centerLon, zoom };
  }, [trip, heat]);

  if (!trip) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 80, paddingHorizontal: space.xl }]}>
        <T v="title">No encontramos este viaje</T>
        <T v="small">Puede que se haya recalculado al añadir fotos nuevas.</T>
      </View>
    );
  }

  const days = Math.max(1, Math.round((trip.endAt - trip.startAt) / 86_400_000) + 1);

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <View style={styles.map}>
        <TravelMap heat={heat} focus={focus} dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }} />
      </View>
      <View style={styles.body}>
        <T v="label">{formatDateRange(trip.startAt, trip.endAt)}</T>
        <T v="hero">{trip.title}</T>
        <View style={styles.facts}>
          <Fact value={`${days}`} label={days === 1 ? 'día' : 'días'} />
          <Fact value={nf.format(trip.photoCount)} label="fotos" />
          <Fact value={`${trip.countries.length || '—'}`} label={trip.countries.length === 1 ? 'país' : 'países'} />
        </View>
        {trip.countries.length > 0 && (
          <View style={styles.chips}>
            {trip.countries.map((c) => (
              <View key={c} style={styles.chip}>
                <T v="small" style={{ color: color.ink }}>
                  {countryName(c)}
                </T>
              </View>
            ))}
          </View>
        )}
        <T v="small" style={{ color: color.inkFaint }}>
          Próximamente: ponerle nombre, unirlo con otro viaje y ver las fotos.
        </T>
      </View>
    </ScrollView>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <View>
      <T v="number">{value}</T>
      <T v="small">{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.paper },
  map: { height: 380, backgroundColor: color.mapSea },
  body: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.xl, gap: space.md },
  facts: { flexDirection: 'row', gap: space.xxl, marginVertical: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
});
