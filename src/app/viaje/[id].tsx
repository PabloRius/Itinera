import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { PhotoViewer } from '@/components/photo-viewer';
import { PlaceSearch } from '@/components/place-search';
import { SharePanel } from '@/components/share-panel';
import TravelMap, { type MapFocus } from '@/components/travel-map';
import { countryName, createCountryLookup, loadCountryIndex } from '@/lib/geo/countries';
import { useLibrary } from '@/lib/library';
import { tripColors } from '@/lib/trips/colors';
import { tripRoute } from '@/lib/trips/route';
import { previousSpot } from '@/lib/trips/spots';
import { formatDateRange } from '@/lib/trips/build';
import { dayRange, toDayKey, tripDays } from '@/lib/trips/dates';
import type { HeatPoint, MapPhoto, TripPhoto } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { errorText } from '@/lib/errors';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, repo, reload } = useLibrary();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= 900;
  const trip = data.trips.find((t) => t.id === id);

  const [heat, setHeat] = useState<HeatPoint[]>([]);
  const [photos, setPhotos] = useState<TripPhoto[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [sureDelete, setSureDelete] = useState<string | null>(null);
  const [editDates, setEditDates] = useState<{ from: string; to: string } | null>(null);
  const [placing, setPlacing] = useState<TripPhoto | null>(null);
  const [draft, setDraft] = useState<{ lat: number; lon: number } | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPhotos = useCallback(() => {
    if (trip?.manual) return repo.tripPhotos(trip.id).then(setPhotos);
    return Promise.resolve();
  }, [repo, trip?.id, trip?.manual]);

  useEffect(() => {
    if (!trip) return;
    if (trip.manual) loadPhotos()?.catch((e) => setError(errorText(e)));
    else repo.heatBetween(trip.startAt, trip.endAt).then(setHeat).catch(() => setHeat([]));
    // Solo al cambiar de viaje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, trip?.id]);

  const autoFocus = useMemo(() => {
    if (!trip || trip.manual || heat.length === 0) return null;
    const lats = heat.map((h) => h[1]);
    const lons = heat.map((h) => h[0]);
    const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons), 0.05);
    return { lat: trip.centerLat, lon: trip.centerLon, zoom: Math.max(2, Math.min(11, Math.log2(360 / span) - 0.8)) };
  }, [trip, heat]);

  const colors = useMemo(() => tripColors(data.trips), [data.trips]);
  const tripColor = trip ? colors[trip.id] : undefined;
  const mapPhotos = useMemo<MapPhoto[]>(
    () =>
      photos
        .filter((p) => p.lat != null && p.id !== placing?.id)
        .map((p) => ({ id: p.id, lat: p.lat!, lon: p.lon!, t: p.takenAt, color: tripColor })),
    [photos, placing, tripColor],
  );

  // En la ficha de un viaje propio, una línea une las fotos por orden de fecha.
  const route = useMemo(
    () => (trip?.manual ? tripRoute(photos.filter((p) => p.lat != null).map((p) => ({ lat: p.lat!, lon: p.lon!, t: p.takenAt }))) : []),
    [trip?.manual, photos],
  );

  if (!trip) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 80, paddingHorizontal: space.xl }]}>
        <T v="title">No encontramos este viaje</T>
        <T v="small">Puede que se haya recalculado al añadir fotos nuevas.</T>
      </View>
    );
  }

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const prevSpot = placing ? previousSpot(photos, placing.id) : null;

  const savePlace = () =>
    act(async () => {
      if (!placing || !draft) return;
      const lookup = createCountryLookup(await loadCountryIndex());
      await repo.setPhotoLocation(placing.id, { ...draft, country: lookup(draft.lat, draft.lon) });
      setPlacing(null);
      setDraft(null);
      await Promise.all([loadPhotos(), reload()]);
    });

  const saveDates = (dates: { from: string; to: string } | null) =>
    act(async () => {
      const range = dates ? dayRange(dates.from, dates.to) : null;
      if (dates && !range) return;
      await repo.setTripDates(trip.id, range);
      setEditDates(null);
      await reload();
    });

  const days = tripDays(trip.startAt, trip.endAt);
  const openPhoto = open != null ? photos[open] : undefined;

  const map = (
    <View style={[styles.map, wide ? { flex: 1 } : { height: placing ? 400 : 360 }]}>
      <TravelMap
        heat={trip.manual ? data.heat : heat}
        photos={mapPhotos}
        route={placing ? [] : route}
        routeColor={tripColor}
        selectedPhoto={openPhoto?.id ?? null}
        draft={draft}
        fitPhotos={trip.manual && !focus}
        focus={focus ?? autoFocus}
        picking={placing != null}
        onPress={(p) => placing && setDraft(p)}
        onPhotoGroup={(g) => {
          // Una foto: se abre. Varias juntas: se acerca el mapa hasta separarlas.
          if (g.ids.length === 1) setOpen(photos.findIndex((p) => p.id === g.ids[0]));
          else setFocus({ lat: g.lat, lon: g.lon, zoom: Math.min(17, g.expandZoom + 0.5) });
        }}
        dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }}
      />
      {placing && (
        <View style={styles.hint} pointerEvents="none">
          <T v="small" style={{ color: color.surface, fontWeight: '600' }}>
            Toca en el mapa dónde se hizo la foto
          </T>
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.root, wide && { flexDirection: 'row' }]}>
      {map}
      <ScrollView
        style={wide ? styles.sideWide : { flex: 1 }}
        contentContainerStyle={[styles.body, { paddingTop: wide ? insets.top + 64 : space.xl, paddingBottom: insets.bottom + space.xxl }]}>
        {editDates ? (
          <View style={styles.panel}>
            <T v="heading">Fechas del viaje</T>
            <DateField label="Desde" value={editDates.from} onChange={(from) => setEditDates({ ...editDates, from })} />
            <DateField label="Hasta" value={editDates.to} onChange={(to) => setEditDates({ ...editDates, to })} />
            <View style={styles.actions}>
              <Button label="Guardar fechas" onPress={() => saveDates(editDates)} />
              <Button label="Cancelar" kind="quiet" onPress={() => setEditDates(null)} />
            </View>
            {trip.manualDates && <Button label="Usar las fechas de las fotos" kind="quiet" onPress={() => saveDates(null)} />}
          </View>
        ) : (
          <Pressable
            disabled={!trip.manual}
            onPress={() => setEditDates({ from: toDayKey(trip.startAt), to: toDayKey(trip.endAt) })}
            style={styles.datesRow}>
            <T v="label">{formatDateRange(trip.startAt, trip.endAt)}</T>
            {trip.manual && (
              <T v="small" style={{ color: color.sea, fontWeight: '600' }}>
                Cambiar fechas
              </T>
            )}
          </Pressable>
        )}
        {renaming != null ? (
          <View style={{ gap: space.sm }}>
            <TextInput style={styles.titleInput} value={renaming} onChangeText={setRenaming} autoFocus />
            <View style={styles.actions}>
              <Button
                label="Guardar nombre"
                disabled={!renaming.trim()}
                onPress={() => act(async () => (await repo.renameTrip(trip.id, renaming), setRenaming(null), await reload()))}
              />
              <Button label="Cancelar" kind="quiet" onPress={() => setRenaming(null)} />
            </View>
          </View>
        ) : (
          <Pressable onPress={() => trip.manual && setRenaming(trip.title)} disabled={!trip.manual}>
            <T v="hero">{trip.title}</T>
            {trip.manual && (
              <T v="small" style={{ color: color.inkFaint }}>
                Toca el nombre para cambiarlo
              </T>
            )}
          </Pressable>
        )}

        <View style={styles.facts}>
          <Fact value={`${days}`} label={days === 1 ? 'día' : 'días'} />
          <Fact value={nf.format(trip.photoCount)} label={photos.some((p) => p.kind === 'place') ? 'fotos y sitios' : 'fotos'} />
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

        {placing && (
          <View style={styles.panel}>
            <T v="heading">¿Dónde se hizo esta foto?</T>
            <PlaceSearch onPick={(r) => (setDraft({ lat: r.lat, lon: r.lon }), setFocus({ lat: r.lat, lon: r.lon, zoom: 14 }))} />
            <View style={styles.actions}>
              <Button label="Guardar este lugar" onPress={savePlace} disabled={!draft} />
              <Button label="Cancelar" kind="quiet" onPress={() => (setPlacing(null), setDraft(null))} />
            </View>
            {prevSpot && (
              <Button
                label="Mismo sitio que la anterior"
                kind="quiet"
                onPress={() => (setDraft(prevSpot), setFocus({ ...prevSpot, zoom: 14 }))}
              />
            )}
            <T v="small">Toca el mapa o arrastra la chincheta para afinar.</T>
          </View>
        )}

        {error && (
          <T v="small" style={{ color: color.danger }}>
            {error}
          </T>
        )}

        {trip.manual ? (
          <>
            <View style={styles.grid}>
              {photos.map((p, i) => (
                <Pressable key={p.id} onPress={() => setOpen(i)} style={(s) => [styles.tile, isActive(s) && { opacity: 0.85 }]}>
                  {p.thumbUrl || p.url ? (
                    <Image source={{ uri: (p.thumbUrl ?? p.url)! }} style={styles.tileImg} />
                  ) : p.kind === 'place' ? (
                    <View style={[styles.tileImg, styles.placeImg]}>
                      <T v="body" style={{ fontSize: 22 }}>
                        📍
                      </T>
                      <T v="small" numberOfLines={2} style={{ textAlign: 'center', color: color.ink, fontWeight: '600' }}>
                        {p.label ?? 'Sitio'}
                      </T>
                    </View>
                  ) : (
                    <View style={[styles.tileImg, { backgroundColor: color.line }]} />
                  )}
                  {p.lat == null && (
                    <View style={styles.badge}>
                      <T v="small" style={{ color: color.surface, fontSize: 12, fontWeight: '600' }}>
                        Sin lugar
                      </T>
                    </View>
                  )}
                </Pressable>
              ))}
            </View>
            <View style={styles.actions}>
              <Button label="Añadir fotos o sitios" onPress={() => router.push({ pathname: '/viaje/nuevo', params: { viaje: trip.id } })} />
              {mapPhotos.length > 0 && (
                <Button label="Verlo en el mapa general" kind="quiet" onPress={() => router.push({ pathname: '/', params: { viaje: trip.id } })} />
              )}
            </View>
            <View style={{ marginTop: space.lg }}>
              <SharePanel trip={trip} onLeft={() => router.back()} />
            </View>
            {trip.sharing !== 'guest' && (
              <View style={{ marginTop: space.xl }}>
                <Button
                  label={
                    confirmDelete
                      ? trip.sharing === 'owner'
                        ? 'Pulsa otra vez: se borra también para quien lo comparte'
                        : 'Pulsa otra vez para borrar el viaje y sus fotos'
                      : 'Borrar viaje'
                  }
                  kind="danger"
                  onPress={() =>
                    confirmDelete
                      ? act(async () => (await repo.deleteTrip(trip.id), await reload(), router.back()))
                      : setConfirmDelete(true)
                  }
                />
              </View>
            )}
          </>
        ) : (
          <T v="small" style={{ color: color.inkFaint }}>
            Viaje detectado a partir de las fechas y lugares de las fotos importadas.
          </T>
        )}
      </ScrollView>

      <PhotoViewer
        photos={photos}
        index={open}
        onIndex={(i) => (setOpen(i), setSureDelete(null))}
        caption={(p) => (p.kind === 'place' ? `${p.label ?? 'Sitio'} · ${trip.title}` : trip.title)}
        onChangeDate={async (p, takenAt) => {
          await repo.setPhotoDate(p.id, takenAt);
          // Las fotos se reordenan por fecha: el visor sigue en la misma foto.
          const list = await repo.tripPhotos(trip.id);
          setPhotos(list);
          setOpen(list.findIndex((x) => x.id === p.id));
          await reload();
        }}
        actions={(p) => [
          {
            label: p.lat == null ? 'Ubicar en el mapa' : 'Cambiar lugar',
            onPress: () => {
              setOpen(null);
              setPlacing(p);
              setDraft(p.lat != null ? { lat: p.lat, lon: p.lon! } : null);
            },
          },
          {
            label: sureDelete === p.id ? '¿Seguro? Pulsa otra vez' : p.kind === 'place' ? 'Borrar sitio' : 'Borrar foto',
            kind: sureDelete === p.id ? 'danger' : 'quiet',
            onPress: () =>
              sureDelete === p.id
                ? act(async () => {
                    await repo.deletePhoto(p.id);
                    setOpen(null);
                    setSureDelete(null);
                    await Promise.all([loadPhotos(), reload()]);
                  })
                : setSureDelete(p.id),
          },
        ]}
      />
    </View>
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
  map: { backgroundColor: color.mapSea, overflow: 'hidden' },
  sideWide: { width: 480, flexGrow: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.line },
  body: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.xl, gap: space.md },
  hint: {
    position: 'absolute',
    top: space.lg,
    alignSelf: 'center',
    backgroundColor: color.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  datesRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  facts: { flexDirection: 'row', gap: space.xxl, marginVertical: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  panel: { gap: space.md, backgroundColor: color.surface, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  titleInput: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 24,
    color: color.ink,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  tile: { width: 132, height: 132, borderRadius: radius.md, overflow: 'hidden' },
  placeImg: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, justifyContent: 'center', alignItems: 'center', padding: 4, gap: 2 },
  tileImg: { width: '100%', height: '100%' },
  badge: { position: 'absolute', left: 6, bottom: 6, backgroundColor: color.accent, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
});
