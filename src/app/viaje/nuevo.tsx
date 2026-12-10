import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { PlaceSearch } from '@/components/place-search';
import TravelMap, { type MapFocus } from '@/components/travel-map';
import { countryName, createCountryLookup, loadCountryIndex } from '@/lib/geo/countries';
import { placeName } from '@/lib/geo/nominatim';
import { useLibrary } from '@/lib/library';
import { pickPhotos, takePaperPhoto } from '@/lib/media/pick';
import { newPlace } from '@/lib/media/pick-common';
import { formatDateRange } from '@/lib/trips/build';
import { dayRange, startOfDay, toDayKey } from '@/lib/trips/dates';
import { previousSpot } from '@/lib/trips/spots';
import type { MapPhoto, NewPhoto } from '@/lib/types';
import { errorText } from '@/lib/errors';
import { Button, isActive, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

const NOON = 12 * 3_600_000;
/** Fuera del componente: solo se llama al pulsar, nunca al pintar. */
const now = () => Date.now();

type Lookup = (lat: number, lon: number) => string | null;

/** Crear un viaje con unas pocas fotos, o añadir fotos a uno existente (?viaje=<id>). */
export default function NewTripScreen() {
  const { viaje: existingId } = useLocalSearchParams<{ viaje?: string }>();
  const router = useRouter();
  const { repo, data, reload } = useLibrary();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= 900;
  const existing = existingId ? data.trips.find((t) => t.id === existingId) : undefined;

  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [photos, setPhotos] = useState<NewPhoto[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [suggested, setSuggested] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ lat: number; lon: number } | null>(null);
  /** Nombre de un sitio sin foto mientras se marca, y el que propone el buscador. */
  const [label, setLabel] = useState('');
  const [labelHint, setLabelHint] = useState('');
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  /** Fechas puestas a mano; null = las de las fotos. */
  const [dates, setDates] = useState<{ from: string; to: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadCountryIndex().then((i) => {
      const fn = createCountryLookup(i);
      setLookup(() => fn);
    });
  }, []);

  // Propuesta de título: el pueblo o comarca de las primeras fotos con lugar.
  const locatedPhotos = photos.filter((p) => p.lat != null);
  const firstLocated = locatedPhotos[0];
  useEffect(() => {
    if (existingId || !firstLocated || suggested) return;
    const pts = photos.filter((p) => p.lat != null).map((p) => ({ lat: p.lat!, lon: p.lon! }));
    placeName(pts).then((n) => setSuggested(n ?? (firstLocated.country ? countryName(firstLocated.country) : null)));
    // Solo cuando aparece la primera foto con lugar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingId, firstLocated?.key, suggested]);

  const choose = async () => {
    setError(null);
    const lk: Lookup = lookup ?? (() => null);
    const res = await pickPhotos(lk);
    if (!res) return;
    setPhotos((prev) => {
      const seen = new Set(prev.map((p) => p.sourceKey));
      return [...prev, ...res.photos.filter((p) => !seen.has(p.sourceKey))].sort((a, b) => a.takenAt - b.takenAt);
    });
    setFailed(res.failed);
  };

  /** Fecha para lo que no la trae: la del viaje (o hoy, si aún no hay ninguna). */
  const tripDay = () => {
    if (existing) return existing.startAt + 12 * 3_600_000;
    const range = dates ? dayRange(dates.from, dates.to) : null;
    if (range) return range.startAt + NOON;
    const known = photos.find((p) => p.dateKnown);
    return known ? known.takenAt : startOfDay(now()) + NOON;
  };

  /** Si nada trae fecha, se piden las del viaje (empiezan en hoy). */
  const askDatesIfNeeded = () => {
    if (!existing && !dates && !photos.some((p) => p.dateKnown)) {
      const today = toDayKey(now());
      setDates({ from: today, to: today });
    }
  };

  const addPlace = () => {
    setError(null);
    const p = newPlace(tripDay());
    askDatesIfNeeded();
    setPhotos((ps) => [...ps, p]);
    startPlacing(p);
  };

  const paper = async () => {
    setError(null);
    try {
      const res = await takePaperPhoto();
      if (!res) return;
      setFailed(res.failed);
      const p = res.photos[0];
      if (!p) return;
      const dated = { ...p, takenAt: tripDay() };
      askDatesIfNeeded();
      setPhotos((ps) => [...ps, dated]);
      startPlacing(dated);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const placingPhoto = photos.find((p) => p.key === placing);
  const update = (key: string, patch: Partial<NewPhoto>) => setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const startPlacing = (p: NewPhoto) => {
    setPlacing(p.key);
    setSelected(p.key);
    setDraft(p.lat != null ? { lat: p.lat, lon: p.lon! } : null);
    setLabel(p.label ?? '');
    setLabelHint('');
  };

  /** Al marcar un sitio sin foto se propone su nombre (pueblo, monumento…). */
  const pickDraft = (pt: { lat: number; lon: number }, name?: string) => {
    setDraft(pt);
    if (placingPhoto?.kind !== 'place') return;
    setLabelHint(name ?? '');
    if (!name) placeName([pt]).then((n) => n && setLabelHint(n), () => undefined);
  };

  const cancelPlacing = () => {
    // Un sitio recién creado sin lugar no sirve de nada: se quita.
    if (placingPhoto?.kind === 'place' && placingPhoto.lat == null) setPhotos((ps) => ps.filter((x) => x.key !== placingPhoto.key));
    setPlacing(null);
    setDraft(null);
  };

  const confirmPlace = () => {
    if (!placing || !draft) return;
    update(placing, {
      lat: draft.lat,
      lon: draft.lon,
      country: lookup?.(draft.lat, draft.lon) ?? null,
      locationSource: 'manual',
      ...(placingPhoto?.kind === 'place' ? { label: label.trim() || labelHint || 'Sitio' } : {}),
    });
    setPlacing(null);
    setDraft(null);
  };

  const save = async () => {
    setError(null);
    setSaving(0);
    try {
      let id = existingId;
      const range = dates ? dayRange(dates.from, dates.to) : null;
      // Lo que no trae fecha toma el primer día del viaje (el puesto a mano, o el del viaje existente).
      const base = range ? range.startAt : existing ? existing.startAt : null;
      const toSave = base != null ? photos.map((p) => (p.dateKnown ? p : { ...p, takenAt: base + 12 * 3_600_000 })) : photos;
      if (id) await repo.addTripPhotos(id, toSave, setSaving);
      else id = await repo.createTrip(title.trim() || suggested || '', toSave, setSaving, range);
      await reload();
      router.replace({ pathname: '/viaje/[id]', params: { id } });
    } catch (e) {
      setError(errorText(e));
      setSaving(null);
    }
  };

  const mapPhotos = useMemo<MapPhoto[]>(
    () => photos.filter((p) => p.lat != null && p.key !== placing).map((p) => ({ id: p.key, lat: p.lat!, lon: p.lon!, t: p.takenAt })),
    [photos, placing],
  );

  const photoRange = photos.length ? { from: toDayKey(photos[0].takenAt), to: toDayKey(photos[photos.length - 1].takenAt) } : null;
  const shownRange = dates ? dayRange(dates.from, dates.to) : null;
  const datesText = shownRange
    ? formatDateRange(shownRange.startAt, shownRange.endAt)
    : photos.length
      ? formatDateRange(photos[0].takenAt, photos[photos.length - 1].takenAt)
      : null;
  const prevSpot = placing ? previousSpot(photos.map((p) => ({ ...p, id: p.key })), placing) : null;
  const pictures = photos.filter((p) => p.kind !== 'place');
  const places = photos.length - pictures.length;
  const undated = pictures.filter((p) => !p.dateKnown).length;
  const anyDated = photos.some((p) => p.dateKnown);
  const located = pictures.filter((p) => p.lat != null).length;

  const map = (
    <View style={[styles.map, wide ? styles.mapWide : { height: placing ? 380 : 300 }]}>
      <TravelMap
        heat={data.heat}
        photos={mapPhotos}
        selectedPhoto={selected}
        draft={draft}
        fitPhotos={!focus}
        focus={focus}
        picking={placing != null}
        onPress={(p) => placing && pickDraft(p)}
        onPhotoGroup={(g) => {
          if (g.ids.length === 1) setSelected(g.ids[0]);
          else setFocus({ lat: g.lat, lon: g.lon, zoom: Math.min(17, g.expandZoom + 0.5) });
        }}
        dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }}
      />
      {placing && (
        <View style={styles.hint} pointerEvents="none">
          <T v="small" style={{ color: color.surface, fontWeight: '600' }}>
            {draft
              ? 'Toca otra vez o arrastra la chincheta para afinar'
              : placingPhoto?.kind === 'place'
                ? 'Toca en el mapa el sitio'
                : 'Toca en el mapa dónde se hizo la foto'}
          </T>
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.root, wide && { flexDirection: 'row' }]}>
      {map}
      <ScrollView
        style={wide ? styles.sideWide : styles.side}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingTop: wide ? insets.top + 64 : space.xl, paddingBottom: insets.bottom + 40 }}>
        <T v="title">{existing ? `Añadir a «${existing.title}»` : 'Nuevo viaje'}</T>

        {placingPhoto ? (
          <View style={styles.panel}>
            <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              {placingPhoto.image && <Image source={{ uri: placingPhoto.image.uri }} style={styles.placingThumb} />}
              <View style={{ flex: 1 }}>
                <T v="heading">{placingPhoto.kind === 'place' ? '¿Qué sitio fue?' : '¿Dónde se hizo?'}</T>
                <T v="small">Toca el punto exacto en el mapa (acerca con dos dedos o la rueda) o búscalo por su nombre.</T>
              </View>
            </View>
            <PlaceSearch
              onPick={(r) => {
                pickDraft({ lat: r.lat, lon: r.lon }, r.name);
                setFocus({ lat: r.lat, lon: r.lon, zoom: 14 });
              }}
            />
            {placingPhoto.kind === 'place' && (
              <View style={{ gap: space.xs }}>
                <T v="label">Nombre del sitio</T>
                <TextInput
                  style={styles.titleInput}
                  value={label}
                  onChangeText={setLabel}
                  placeholder={labelHint || 'Por ejemplo: Playa de la Concha'}
                  placeholderTextColor={color.inkFaint}
                  maxLength={120}
                />
              </View>
            )}
            <View style={styles.actions}>
              <Button label="Guardar este lugar" onPress={confirmPlace} disabled={!draft} />
              <Button label="Cancelar" kind="quiet" onPress={cancelPlacing} />
            </View>
            {prevSpot && (
              <Button
                label="Mismo sitio que la anterior"
                kind="quiet"
                onPress={() => {
                  pickDraft(prevSpot);
                  setFocus({ ...prevSpot, zoom: 14 });
                }}
              />
            )}
            {placingPhoto.lat != null && placingPhoto.kind !== 'place' && (
              <Button
                label="Dejarla sin lugar"
                kind="quiet"
                onPress={() => {
                  update(placingPhoto.key, { lat: null, lon: null, country: null, locationSource: null });
                  setPlacing(null);
                  setDraft(null);
                }}
              />
            )}
          </View>
        ) : photos.length === 0 ? (
          <View style={styles.panel}>
            <T v="body">
              Elige unas pocas fotos del viaje: las que mejor lo cuenten. Con ellas marcamos en el mapa por dónde pasasteis.
            </T>
            <T v="small">Se guarda una copia reducida de cada foto, solo visible para tu cuenta. El original no se toca.</T>
            <View style={styles.actions}>
              <Button label="Elegir fotos" onPress={choose} />
            </View>
            <T v="small" style={{ marginTop: space.md }}>
              ¿Un viaje de antes de las cámaras digitales?
            </T>
            <View style={styles.actions}>
              <Button label="Foto de una foto en papel" kind="quiet" onPress={paper} />
              <Button label="Marcar sitios sin foto" kind="quiet" onPress={addPlace} />
            </View>
            {error && (
              <T v="small" style={{ color: color.danger }}>
                {error}
              </T>
            )}
          </View>
        ) : (
          <>
            {!existing && (
              <View style={{ gap: space.xs }}>
                <T v="label">Nombre del viaje</T>
                <TextInput
                  style={styles.titleInput}
                  value={title}
                  onChangeText={setTitle}
                  placeholder={suggested ?? 'Por ejemplo: Delta del Ebro'}
                  placeholderTextColor={color.inkFaint}
                />
              </View>
            )}
            {!existing &&
              (dates ? (
                <View style={styles.datesBox}>
                  <T v="label">Fechas del viaje</T>
                  <DateField label="Desde" value={dates.from} onChange={(from) => setDates({ ...dates, from })} />
                  <DateField label="Hasta" value={dates.to} onChange={(to) => setDates({ ...dates, to })} />
                  {anyDated && <Button label="Usar las fechas de las fotos" kind="quiet" onPress={() => setDates(null)} />}
                </View>
              ) : (
                <View style={styles.datesRow}>
                  <T v="body">{datesText}</T>
                  <Pressable accessibilityRole="button" onPress={() => photoRange && setDates(photoRange)} hitSlop={8}>
                    <T v="small" style={{ color: color.sea, fontWeight: '600' }}>
                      Cambiar fechas
                    </T>
                  </Pressable>
                </View>
              ))}
            <T v="small">
              {pictures.length} {pictures.length === 1 ? 'foto' : 'fotos'} · {located} con lugar
              {places > 0 ? ` · ${places} ${places === 1 ? 'sitio' : 'sitios'} sin foto` : ''}
              {!dates && !existing ? ' · fechas sacadas de las fotos' : ''}
            </T>
            {undated > 0 && (
              <T v="small" style={{ color: color.accent }}>
                {undated === 1 ? 'Una foto no trae fecha' : `${undated} fotos no traen fecha`}: les ponemos la del viaje. Puedes
                cambiarla luego, al abrir la foto.
              </T>
            )}
            {located < pictures.length && (
              <T v="small" style={{ color: color.accent }}>
                {pictures.length - located === 1 ? 'Una foto no trae' : `${pictures.length - located} fotos no traen`} ubicación: pulsa
                «Ubicar» para marcarla en el mapa. También pueden quedarse sin lugar.
              </T>
            )}
            {failed.length > 0 && (
              <T v="small" style={{ color: color.danger }}>
                No hemos podido abrir {failed.join(', ')}. Se guardan su fecha y lugar, pero sin imagen. Si es una foto muy
                rara, prueba a exportarla como JPEG desde la app Fotos.
              </T>
            )}
            <View style={styles.grid}>
              {photos.map((p) => (
                <PhotoTile
                  key={p.key}
                  photo={p}
                  selected={p.key === selected}
                  onPress={() => {
                    setSelected(p.key);
                    if (p.lat != null) setFocus({ lat: p.lat, lon: p.lon!, zoom: 13 });
                  }}
                  onPlace={() => startPlacing(p)}
                  onRemove={() => setPhotos((ps) => ps.filter((x) => x.key !== p.key))}
                />
              ))}
            </View>
            <View style={styles.actions}>
              <Button label="Añadir más fotos" kind="quiet" onPress={choose} />
              <Button label="Foto en papel" kind="quiet" onPress={paper} />
              <Button label="Añadir un sitio" kind="quiet" onPress={addPlace} />
            </View>
            {error && (
              <T v="small" style={{ color: color.danger }}>
                No se ha podido guardar: {error}
              </T>
            )}
            <Button
              label={saving != null ? `Guardando ${saving} de ${photos.length}…` : existing ? 'Añadir al viaje' : 'Guardar viaje'}
              onPress={save}
              busy={saving != null}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function PhotoTile({
  photo,
  selected,
  onPress,
  onPlace,
  onRemove,
}: {
  photo: NewPhoto;
  selected: boolean;
  onPress: () => void;
  onPlace: () => void;
  onRemove: () => void;
}) {
  const hasPlace = photo.lat != null;
  return (
    <View style={[styles.tile, selected && styles.tileSelected]}>
      <Pressable onPress={onPress} accessibilityLabel={photo.name}>
        {photo.image ? (
          <Image source={{ uri: photo.image.thumbUri ?? photo.image.uri }} style={styles.tileImg} />
        ) : photo.kind === 'place' ? (
          <View style={[styles.tileImg, styles.placeImg]}>
            <T v="body" style={{ fontSize: 22 }}>
              📍
            </T>
            <T v="small" numberOfLines={2} style={{ textAlign: 'center', color: color.ink, fontWeight: '600' }}>
              {photo.label ?? 'Sitio'}
            </T>
          </View>
        ) : (
          <View style={[styles.tileImg, styles.noImg]}>
            <T v="small" numberOfLines={2} style={{ textAlign: 'center' }}>
              {photo.name}
            </T>
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={photo.kind === 'place' ? 'Quitar sitio' : 'Quitar foto'}
        onPress={onRemove}
        style={(s) => [styles.remove, isActive(s) && { opacity: 0.8 }]}>
        <T v="small" style={{ color: color.surface, fontWeight: '700', lineHeight: 16 }}>
          ×
        </T>
      </Pressable>
      <Pressable onPress={onPlace} style={(s) => [styles.tileFoot, !hasPlace && styles.tileFootTodo, isActive(s) && { opacity: 0.8 }]}>
        <T v="small" numberOfLines={1} style={[{ fontSize: 13 }, !hasPlace && { color: color.surface, fontWeight: '600' }]}>
          {hasPlace ? (photo.country ? countryName(photo.country) : 'Con lugar') : 'Ubicar'}
        </T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.paper },
  map: { backgroundColor: color.mapSea, overflow: 'hidden' },
  mapWide: { flex: 1, height: '100%' },
  side: { flex: 1 },
  sideWide: { width: 460, flexGrow: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.line },
  hint: {
    position: 'absolute',
    top: space.lg,
    alignSelf: 'center',
    backgroundColor: color.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  panel: { gap: space.md },
  datesRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  datesBox: { gap: space.md, backgroundColor: color.surface, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  placingThumb: { width: 64, height: 64, borderRadius: radius.sm },
  titleInput: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 20,
    color: color.ink,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: 118, borderRadius: radius.md, overflow: 'hidden', backgroundColor: color.surface, borderWidth: 2, borderColor: 'transparent' },
  tileSelected: { borderColor: color.accent },
  tileImg: { width: '100%', height: 96 },
  placeImg: { backgroundColor: color.paper, justifyContent: 'center', alignItems: 'center', padding: space.xs, gap: 2 },
  noImg: { backgroundColor: color.line, justifyContent: 'center', padding: space.xs },
  tileFoot: { paddingVertical: 6, paddingHorizontal: space.sm, alignItems: 'center' },
  tileFootTodo: { backgroundColor: color.accent },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(31,43,41,.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
