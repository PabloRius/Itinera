import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { countryName } from '@/lib/geo/countries';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import type { Trip } from '@/lib/types';
import { isActive, nf, Screen, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

export default function TripsScreen() {
  const { data, loading } = useLibrary();
  const byYear = useMemo(() => {
    const groups = new Map<number, Trip[]>();
    for (const t of data.trips) {
      const y = new Date(t.startAt).getFullYear();
      if (!groups.has(y)) groups.set(y, []);
      groups.get(y)!.push(t);
    }
    return [...groups.entries()];
  }, [data.trips]);

  return (
    <Screen>
      <T v="hero">Viajes</T>
      {data.trips.length === 0 ? (
        <T v="small">
          {loading
            ? 'Cargando…'
            : 'Todavía no hay viajes. En la pestaña Fotos puedes elegir la carpeta de fotos y los viajes aparecerán solos.'}
        </T>
      ) : (
        <T v="small">
          {nf.format(data.trips.length)} viajes encontrados a partir de las fechas y lugares de las fotos.
        </T>
      )}

      {byYear.map(([year, trips]) => (
        <View key={year} style={styles.year}>
          <View style={styles.yearHead}>
            <T v="title" style={{ color: color.accent }}>
              {year}
            </T>
            <View style={styles.rule} />
          </View>
          {trips.map((t) => (
            <TripRow key={t.id} trip={t} />
          ))}
        </View>
      ))}
    </Screen>
  );
}

function TripRow({ trip }: { trip: Trip }) {
  const router = useRouter();
  const days = Math.max(1, Math.round((trip.endAt - trip.startAt) / 86_400_000) + 1);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/viaje/[id]', params: { id: trip.id } })}
      style={(state) => [styles.row, isActive(state) && styles.rowActive]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading">{trip.title}</T>
          <T v="small">{formatDateRange(trip.startAt, trip.endAt)}</T>
          {trip.countries.length > 2 && (
            <T v="small" style={{ color: color.inkFaint }}>
              {trip.countries.map(countryName).join(' · ')}
            </T>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="body" style={{ fontWeight: '600' }}>
            {days} {days === 1 ? 'día' : 'días'}
          </T>
          <T v="small">{nf.format(trip.photoCount)} fotos</T>
        </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  year: { gap: space.xs, marginTop: space.lg },
  yearHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    marginHorizontal: -space.md,
    borderRadius: radius.md,
  },
  rowActive: { backgroundColor: color.surface },
});
