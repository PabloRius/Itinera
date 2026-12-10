import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { InvitesBox } from '@/components/invites-box';
import { PlacesList } from '@/components/places-list';
import { countryName } from '@/lib/geo/countries';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import { tripColors } from '@/lib/trips/colors';
import { tripDays } from '@/lib/trips/dates';
import type { Trip } from '@/lib/types';
import { Button, isActive, nf, Screen, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

export default function TripsScreen() {
  const { data, loading } = useLibrary();
  const router = useRouter();
  const colors = useMemo(() => tripColors(data.trips), [data.trips]);
  const [view, setView] = useState<'date' | 'places'>('date');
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
      <View style={styles.head}>
        <T v="hero">Viajes</T>
        <Button label="Nuevo viaje" onPress={() => router.push('/viaje/nuevo')} />
      </View>
      <InvitesBox />
      {data.trips.length > 0 && (
        <View style={styles.segment}>
          <Segment label="Por fecha" active={view === 'date'} onPress={() => setView('date')} />
          <Segment label="Por lugares" active={view === 'places'} onPress={() => setView('places')} />
        </View>
      )}
      {view === 'places' ? (
        <PlacesList colors={colors} />
      ) : data.trips.length === 0 ? (
        <T v="small">
          {loading
            ? 'Cargando…'
            : 'Todavía no hay viajes. Pulsa «Nuevo viaje» y elige unas cuantas fotos: con ellas marcamos en el mapa por dónde pasasteis.'}
        </T>
      ) : (
        <T v="small">{nf.format(data.trips.length)} viajes.</T>
      )}

      {view === 'date' && byYear.map(([year, trips]) => (
        <View key={year} style={styles.year}>
          <View style={styles.yearHead}>
            <T v="title" style={{ color: color.accent }}>
              {year}
            </T>
            <View style={styles.rule} />
          </View>
          {trips.map((t) => (
            <TripRow key={t.id} trip={t} color={colors[t.id]} />
          ))}
        </View>
      ))}
    </Screen>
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

function TripRow({ trip, color: dot }: { trip: Trip; color?: string }) {
  const router = useRouter();
  const days = tripDays(trip.startAt, trip.endAt);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/viaje/[id]', params: { id: trip.id } })}
      style={(state) => [styles.row, isActive(state) && styles.rowActive]}>
        {trip.manual && (
          trip.coverUrl ? <Image source={{ uri: trip.coverUrl }} style={styles.cover} /> : <View style={[styles.cover, styles.coverEmpty]} />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {trip.manual && dot && <View style={[styles.dot, { backgroundColor: dot }]} accessibilityElementsHidden />}
            <T v="heading" style={{ flexShrink: 1 }}>
              {trip.title}
            </T>
          </View>
          <T v="small">
            {formatDateRange(trip.startAt, trip.endAt)}
            {trip.sharing === 'guest' ? ' · compartido contigo' : trip.sharing === 'owner' ? ' · compartido' : ''}
          </T>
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
  segment: { flexDirection: 'row', backgroundColor: color.surface, borderRadius: radius.pill, padding: 3, borderWidth: 1, borderColor: color.line },
  segmentItem: { flex: 1, paddingVertical: 10, paddingHorizontal: space.md, borderRadius: radius.pill },
  segmentActive: { backgroundColor: color.ink },
  dot: { width: 12, height: 12, borderRadius: 6 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
  cover: { width: 64, height: 64, borderRadius: radius.md },
  coverEmpty: { backgroundColor: color.accentSoft },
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
