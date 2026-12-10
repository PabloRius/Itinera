import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { PhotoViewer } from '@/components/photo-viewer';
import { errorText } from '@/lib/errors';
import { groupPlaces, type Place } from '@/lib/geo/places';
import { placeName } from '@/lib/geo/nominatim';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import type { MapPhoto, Trip, TripPhoto } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

const YEAR = (t: number) => new Date(t).getFullYear();

/** Años de las visitas, sin repetir: «2019, 2020 y 2024». */
function yearsText(trips: Trip[]): string {
  const ys = [...new Set(trips.map((t) => YEAR(t.startAt)))];
  return ys.length <= 1 ? String(ys[0] ?? '') : `${ys.slice(0, -1).join(', ')} y ${ys[ys.length - 1]}`;
}

/** Vista «Lugares»: zonas por las que habéis pasado, cuántas veces y con qué fotos. */
export function PlacesList({ colors }: { colors: Record<string, string> }) {
  const { data, repo } = useLibrary();
  const [spots, setSpots] = useState<MapPhoto[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /** Nombres buscados a mano (Nominatim, solo al pulsar). */
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    repo.mapPhotos().then(
      (p) => live && setSpots(p),
      () => live && setSpots([]),
    );
    return () => {
      live = false;
    };
  }, [repo, data]);

  const places = useMemo(() => groupPlaces(spots ?? []), [spots]);
  const tripById = useMemo(() => new Map(data.trips.map((t) => [t.id, t])), [data.trips]);

  if (spots == null) return <T v="small">Cargando…</T>;
  if (places.length === 0) {
    return <T v="small">Cuando haya viajes con fotos ubicadas, aquí se agrupan por sitios: cuántas veces habéis ido a cada uno.</T>;
  }
  const repeated = places.filter((p) => p.trips.length > 1).length;

  return (
    <View style={{ gap: space.sm }}>
      <T v="small">
        {nf.format(places.length)} {places.length === 1 ? 'sitio' : 'sitios'}
        {repeated > 0 ? ` · ${repeated} ${repeated === 1 ? 'repetido' : 'repetidos'}` : ''}.
      </T>
      {places.map((p) => {
        const trips = p.trips.map((id) => tripById.get(id)).filter((t): t is Trip => !!t);
        // Nombre: el buscado a mano, o el del primer viaje que pasó por aquí.
        const main = trips[0];
        const name = names[p.key] ?? main?.title ?? 'Sitio';
        return (
          <PlaceCard
            key={p.key}
            place={p}
            name={name}
            trips={trips}
            colors={colors}
            open={open === p.key}
            onToggle={() => setOpen(open === p.key ? null : p.key)}
            onNamed={(n) => setNames((s) => ({ ...s, [p.key]: n }))}
            hasOwnName={p.key in names}
          />
        );
      })}
    </View>
  );
}

function PlaceCard({
  place,
  name,
  trips,
  colors,
  open,
  onToggle,
  onNamed,
  hasOwnName,
}: {
  place: Place;
  name: string;
  trips: Trip[];
  colors: Record<string, string>;
  open: boolean;
  onToggle: () => void;
  onNamed: (n: string) => void;
  hasOwnName: boolean;
}) {
  const { repo } = useLibrary();
  const router = useRouter();
  const [photos, setPhotos] = useState<TripPhoto[] | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visits = trips.length;
  const cover = trips.find((t) => t.coverUrl)?.coverUrl ?? null;

  useEffect(() => {
    if (!open || photos) return;
    let live = true;
    repo.photosByIds(place.photoIds.slice(0, 60)).then(
      (ps) => live && setPhotos([...ps].sort((a, b) => a.takenAt - b.takenAt)),
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [open, photos, repo, place.photoIds]);

  async function findName() {
    setNaming(true);
    setError(null);
    try {
      const n = await placeName([{ lat: place.lat, lon: place.lon }]);
      if (n) onNamed(n);
      else setError('No hemos encontrado un nombre para esta zona.');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setNaming(false);
    }
  }

  return (
    <View style={[styles.card, open && styles.cardOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={(s) => [styles.head, isActive(s) && { opacity: 0.8 }]}>
        {cover ? <Image source={{ uri: cover }} style={styles.cover} /> : <View style={[styles.cover, styles.coverEmpty]} />}
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading" numberOfLines={2}>
            {name}
          </T>
          <T v="small">
            {visits <= 1 ? 'Una visita' : `${visits} visitas`} · {yearsText(trips)} · {nf.format(place.photoIds.length)}{' '}
            {place.photoIds.length === 1 ? 'foto' : 'fotos'}
          </T>
        </View>
        {visits > 1 && (
          <View style={styles.badge}>
            <T v="label" style={{ color: color.accent }}>
              ×{visits}
            </T>
          </View>
        )}
      </Pressable>

      {open && (
        <View style={{ gap: space.md, paddingTop: space.sm }}>
          <View style={{ gap: space.xs }}>
            {trips.map((t) => (
              <Pressable
                key={t.id}
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/viaje/[id]', params: { id: t.id } })}
                style={(s) => [styles.visit, isActive(s) && { backgroundColor: color.paper }]}>
                <View style={[styles.dot, { backgroundColor: colors[t.id] ?? color.accent }]} />
                <T v="body" style={{ flex: 1 }} numberOfLines={1}>
                  {t.title}
                </T>
                <T v="small">{formatDateRange(t.startAt, t.endAt)}</T>
              </Pressable>
            ))}
          </View>
          {photos == null && !error && <T v="small">Cargando fotos…</T>}
          {photos && (
            <View style={styles.thumbs}>
              {photos.map((ph, i) => (
                <Pressable key={ph.id} onPress={() => setViewer(i)} style={(s) => [isActive(s) && { opacity: 0.85 }]}>
                  {ph.thumbUrl || ph.url ? (
                    <Image source={{ uri: (ph.thumbUrl ?? ph.url)! }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.placeThumb]}>
                      <T v="small" numberOfLines={3} style={{ textAlign: 'center', color: color.ink, fontWeight: '600' }}>
                        📍 {ph.label ?? 'Sitio'}
                      </T>
                    </View>
                  )}
                </Pressable>
              ))}
            </View>
          )}
          {error && (
            <T v="small" style={{ color: color.danger }}>
              {error}
            </T>
          )}
          <View style={styles.actions}>
            <Button
              label="Ver en el mapa"
              kind="quiet"
              onPress={() => router.push({ pathname: '/', params: { lat: String(place.lat), lon: String(place.lon) } })}
            />
            {!hasOwnName && <Button label="Buscar el nombre de la zona" kind="quiet" busy={naming} onPress={findName} />}
          </View>
        </View>
      )}

      {photos && (
        <PhotoViewer
          photos={photos}
          index={viewer}
          onIndex={setViewer}
          caption={(ph) => ph.label ?? trips.find((t) => t.id === ph.tripId)?.title ?? null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
    padding: space.md,
  },
  cardOpen: { borderColor: color.inkFaint },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cover: { width: 56, height: 56, borderRadius: radius.sm },
  coverEmpty: { backgroundColor: color.accentSoft },
  badge: { backgroundColor: color.accentSoft, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  visit: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, paddingHorizontal: space.xs, borderRadius: radius.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumb: { width: 84, height: 84, borderRadius: radius.sm },
  placeThumb: { backgroundColor: color.paper, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center', padding: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
