import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaceSearch } from '@/components/place-search';
import TravelMap, { type MapFocus, type MapPin } from '@/components/travel-map';
import { countryName, createCountryLookup, loadCountryIndex } from '@/lib/geo/countries';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import type { HeatPoint, TripPhoto } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, repo, reload } = useLibrary();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= 900;
  const trip = data.trips.find((t) => t.id === id);

  const [heat, setHeat] = useState<HeatPoint[]>([]);
  const [photos, setPhotos] = useState<TripPhoto[]>([]);
  const [open, setOpen] = useState<TripPhoto | null>(null);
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
    if (trip.manual) loadPhotos()?.catch((e) => setError(String(e)));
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

  const pins = useMemo<MapPin[]>(() => {
    const out: MapPin[] = photos
      .filter((p) => p.lat != null && p.id !== placing?.id)
      .map((p) => ({ id: p.id, lat: p.lat!, lon: p.lon!, kind: 'photo', thumb: p.url }));
    if (draft) out.push({ id: 'draft', ...draft, kind: 'draft' });
    return out;
  }, [photos, placing, draft]);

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
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const savePlace = () =>
    act(async () => {
      if (!placing || !draft) return;
      const lookup = createCountryLookup(await loadCountryIndex());
      await repo.setPhotoLocation(placing.id, { ...draft, country: lookup(draft.lat, draft.lon) });
      setPlacing(null);
      setDraft(null);
      await Promise.all([loadPhotos(), reload()]);
    });

  const days = Math.max(1, Math.round((trip.endAt - trip.startAt) / 86_400_000) + 1);
  const located = photos.filter((p) => p.lat != null);
  const center = located.length
    ? { lat: located.reduce((s, p) => s + p.lat!, 0) / located.length, lon: located.reduce((s, p) => s + p.lon!, 0) / located.length }
    : { lat: trip.centerLat, lon: trip.centerLon };

  const map = (
    <View style={[styles.map, wide ? { flex: 1 } : { height: placing ? 400 : 360 }]}>
      <TravelMap
        heat={trip.manual ? data.heat : heat}
        pins={pins}
        fitPins={trip.manual && !focus}
        focus={focus ?? autoFocus}
        picking={placing != null}
        onPress={(p) => placing && setDraft(p)}
        onPinPress={(pid) => setOpen(photos.find((p) => p.id === pid) ?? null)}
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
        <T v="label">{formatDateRange(trip.startAt, trip.endAt)}</T>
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

        {placing && (
          <View style={styles.panel}>
            <T v="heading">¿Dónde se hizo esta foto?</T>
            <PlaceSearch onPick={(r) => (setDraft({ lat: r.lat, lon: r.lon }), setFocus({ lat: r.lat, lon: r.lon, zoom: 14 }))} />
            <View style={styles.actions}>
              <Button label="Guardar este lugar" onPress={savePlace} disabled={!draft} />
              <Button label="Cancelar" kind="quiet" onPress={() => (setPlacing(null), setDraft(null))} />
            </View>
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
              {photos.map((p) => (
                <Pressable key={p.id} onPress={() => setOpen(p)} style={(s) => [styles.tile, isActive(s) && { opacity: 0.85 }]}>
                  {p.url ? <Image source={{ uri: p.url }} style={styles.tileImg} /> : <View style={[styles.tileImg, { backgroundColor: color.line }]} />}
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
              <Button label="Añadir fotos" onPress={() => router.push({ pathname: '/viaje/nuevo', params: { viaje: trip.id } })} />
              {located.length > 0 && (
                <Button
                  label="¿Qué nos faltó ver aquí?"
                  kind="quiet"
                  onPress={() => router.push({ pathname: '/', params: { lat: String(center.lat), lon: String(center.lon), explorar: '1' } })}
                />
              )}
            </View>
            <View style={{ marginTop: space.xl }}>
              <Button
                label={confirmDelete ? 'Pulsa otra vez para borrar el viaje y sus fotos' : 'Borrar viaje'}
                kind="danger"
                onPress={() =>
                  confirmDelete
                    ? act(async () => (await repo.deleteTrip(trip.id), await reload(), router.back()))
                    : setConfirmDelete(true)
                }
              />
            </View>
          </>
        ) : (
          <T v="small" style={{ color: color.inkFaint }}>
            Viaje detectado a partir de las fechas y lugares de las fotos importadas.
          </T>
        )}
      </ScrollView>

      <Lightbox
        key={open?.id ?? 'none'}
        photo={open}
        onClose={() => setOpen(null)}
        onPlace={(p) => {
          setOpen(null);
          setPlacing(p);
          setDraft(p.lat != null ? { lat: p.lat, lon: p.lon! } : null);
        }}
        onDelete={(p) =>
          act(async () => {
            await repo.deletePhoto(p.id);
            setOpen(null);
            await Promise.all([loadPhotos(), reload()]);
          })
        }
      />
    </View>
  );
}

function Lightbox({
  photo,
  onClose,
  onPlace,
  onDelete,
}: {
  photo: TripPhoto | null;
  onClose: () => void;
  onPlace: (p: TripPhoto) => void;
  onDelete: (p: TripPhoto) => void;
}) {
  const insets = useSafeAreaInsets();
  const [sure, setSure] = useState(false);
  if (!photo) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={[styles.lightbox, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        {photo.url && <Image source={{ uri: photo.url }} style={styles.big} resizeMode="contain" />}
        <View style={styles.lightboxBar}>
          <T v="small" style={{ color: color.surface }}>
            {DATE.format(photo.takenAt)}
            {photo.country ? ` · ${countryName(photo.country)}` : ' · sin lugar'}
          </T>
          <View style={styles.actions}>
            <Button label={photo.lat == null ? 'Ubicar en el mapa' : 'Cambiar lugar'} onPress={() => onPlace(photo)} />
            <Button label={sure ? '¿Seguro? Pulsa otra vez' : 'Borrar foto'} kind="quiet" onPress={() => (sure ? onDelete(photo) : setSure(true))} />
            <Button label="Cerrar" kind="quiet" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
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
  tileImg: { width: '100%', height: '100%' },
  badge: { position: 'absolute', left: 6, bottom: 6, backgroundColor: color.accent, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  lightbox: { flex: 1, backgroundColor: 'rgba(20,26,25,.94)', justifyContent: 'center', paddingHorizontal: space.lg, gap: space.lg },
  big: { flex: 1, width: '100%' },
  lightboxBar: { alignItems: 'center', gap: space.md },
});
