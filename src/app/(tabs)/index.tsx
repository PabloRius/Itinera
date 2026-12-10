import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PeriodChips } from '@/components/period-chips';
import { PhotoViewer } from '@/components/photo-viewer';
import { PlaceSearch } from '@/components/place-search';
import TravelMap, { type MapFocus, type PhotoGroup, type Viewport } from '@/components/travel-map';
import { WishForm } from '@/components/wish-form';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/errors';
import { countryName } from '@/lib/geo/countries';
import { placeName } from '@/lib/geo/nominatim';
import { useLibrary } from '@/lib/library';
import { tripColors } from '@/lib/trips/colors';
import { inPeriod, periodsFor } from '@/lib/trips/periods';
import { tripRoute } from '@/lib/trips/route';
import type { HeatPoint, MapPhoto, TripPhoto, Wish } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

/** A partir de este zoom el calor se pinta foto a foto. */
const FINE_ZOOM = 8;
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** Panel inferior: fotos de un grupo, un sitio pendiente, o uno nuevo que se está marcando. */
type Panel =
  | { kind: 'group'; group: PhotoGroup; photos: TripPhoto[]; place: string | null; error: string | null }
  | { kind: 'wish'; id: string; editing: boolean; sure: boolean }
  | { kind: 'newWish'; draft: { lat: number; lon: number } | null; suggested: string };

export default function MapScreen() {
  const { data, repo, reload } = useLibrary();
  const { mode: authMode } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = width < 700;
  const { deseo, viaje, lat, lon } = useLocalSearchParams<{ deseo?: string; viaje?: string; lat?: string; lon?: string }>();
  const [mode, setMode] = useState<'heat' | 'countries'>('heat');
  const [view, setView] = useState<Viewport | null>(null);
  const [fineHeat, setFineHeat] = useState<HeatPoint[] | null>(null);
  const [periodKey, setPeriodKey] = useState<string | null>(null);
  const [periodHeat, setPeriodHeat] = useState<HeatPoint[] | null>(null);
  const [photos, setPhotos] = useState<MapPhoto[]>([]);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [invites, setInvites] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photos: TripPhoto[]; index: number | null }>({ photos: [], index: null });
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  /** Viaje resaltado: solo se ven sus puntos y su recorrido. */
  const [onlyTrip, setOnlyTrip] = useState<string | null>(null);
  /** Alto real de la tarjeta de arriba, para encuadrar sin que tape puntos. */
  const [cardHeight, setCardHeight] = useState(200);
  const heatReq = useRef(0);
  const groupReq = useRef(0);
  const { stats, trips, countries } = data;

  const periods = useMemo(() => periodsFor(stats.firstAt, stats.lastAt), [stats.firstAt, stats.lastAt]);
  const period = periods.find((p) => p.key === periodKey) ?? null;

  // Los puntos se recargan cuando cambian los datos (viaje nuevo, foto movida…).
  useEffect(() => {
    let live = true;
    repo.mapPhotos().then(
      (p) => live && setPhotos(p),
      () => undefined,
    );
    repo.wishes().then(
      (w) => live && setWishes(w),
      () => undefined,
    );
    repo.invites().then(
      (i) => live && setInvites(i.length),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [repo, data]);

  // Calor del periodo elegido (vista general).
  useEffect(() => {
    if (!period) return;
    let live = true;
    repo.heatBetween(period.from, period.to, 0.01).then(
      (h) => live && setPeriodHeat(h),
      () => live && setPeriodHeat([]),
    );
    return () => {
      live = false;
    };
  }, [repo, period, data]);

  function loadFineHeat(v: Viewport, p = period) {
    const req = ++heatReq.current;
    if (v.zoom >= FINE_ZOOM) {
      repo.heatIn(v, p ? { from: p.from, to: p.to } : null).then(
        (h) => req === heatReq.current && setFineHeat(h),
        () => undefined,
      );
    } else {
      setFineHeat(null);
    }
  }

  function onViewportChange(v: Viewport) {
    setView(v);
    loadFineHeat(v);
  }

  function choosePeriod(key: string | null) {
    setPeriodKey(key);
    setPeriodHeat(null);
    if (view) loadFineHeat(view, periods.find((p) => p.key === key) ?? null);
  }

  // Desde Descubrir: «ver en el mapa» un sitio pendiente.
  const [seenParam, setSeenParam] = useState<string | null>(null);
  const paramWish = deseo ? wishes.find((w) => w.id === deseo) : undefined;
  if (paramWish && seenParam !== paramWish.id) {
    setSeenParam(paramWish.id);
    setPanel({ kind: 'wish', id: paramWish.id, editing: false, sure: false });
    setFocus({ lat: paramWish.lat, lon: paramWish.lon, zoom: 11 });
  }

  // Desde la ficha de un viaje: «verlo en el mapa general».
  const [seenTrip, setSeenTrip] = useState<string | null>(null);
  if (viaje && seenTrip !== viaje && trips.some((t) => t.id === viaje)) {
    setSeenTrip(viaje);
    setOnlyTrip(viaje);
    setPanel(null);
    setMode('heat');
  }

  // Desde «Lugares»: ver una zona en el mapa.
  const [seenSpot, setSeenSpot] = useState<string | null>(null);
  const spot = lat && lon ? `${lat},${lon}` : null;
  if (spot && seenSpot !== spot && Number.isFinite(+lat!) && Number.isFinite(+lon!)) {
    setSeenSpot(spot);
    setOnlyTrip(null);
    setPanel(null);
    setMode('heat');
    setFocus({ lat: +lat!, lon: +lon!, zoom: 10 });
  }

  async function openGroup(group: PhotoGroup) {
    if (panel?.kind === 'newWish') return;
    const req = ++groupReq.current;
    setSelected(null);
    setPanelError(null);
    try {
      const list = await repo.photosByIds(group.ids);
      if (req !== groupReq.current) return;
      if (group.total === 1 && list.length === 1) {
        setPanel(null);
        setSelected(list[0].id);
        setViewer({ photos: list, index: 0 });
        return;
      }
      setPanel({ kind: 'group', group, photos: list, place: null, error: null });
      const name = await placeName([{ lat: group.lat, lon: group.lon }]).catch(() => null);
      if (req === groupReq.current) setPanel((s) => (s?.kind === 'group' ? { ...s, place: name } : s));
    } catch (e) {
      if (req === groupReq.current) setPanel({ kind: 'group', group, photos: [], place: null, error: errorText(e) });
    }
  }

  /** Al marcar un sitio nuevo: se propone su nombre (pueblo o comarca). */
  function setDraft(p: { lat: number; lon: number }, name?: string) {
    setPanel({ kind: 'newWish', draft: p, suggested: name ?? '' });
    if (name) return;
    placeName([p]).then(
      (n) => n && setPanel((s) => (s?.kind === 'newWish' && s.draft === p ? { ...s, suggested: n } : s)),
      () => undefined,
    );
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setPanelError(null);
    try {
      await fn();
    } catch (e) {
      setPanelError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const tripTitle = (p: TripPhoto) => p.label ?? trips.find((t) => t.id === p.tripId)?.title ?? null;
  const zoomed = (view?.zoom ?? 0) >= FINE_ZOOM;
  const heat = zoomed && fineHeat ? fineHeat : period ? (periodHeat ?? []) : data.heat;
  const colors = useMemo(() => tripColors(trips), [trips]);
  const shownPhotos = useMemo(
    () =>
      mode === 'heat'
        ? photos
            .filter((p) => (onlyTrip ? p.trip === onlyTrip : inPeriod(p.t, period)))
            .map((p) => (p.trip && colors[p.trip] ? { ...p, color: colors[p.trip] } : p))
        : [],
    [mode, photos, period, onlyTrip, colors],
  );
  const route = useMemo(() => (onlyTrip ? tripRoute(shownPhotos) : []), [onlyTrip, shownPhotos]);
  const highlighted = onlyTrip ? trips.find((t) => t.id === onlyTrip) : undefined;
  const openWish = panel?.kind === 'wish' ? wishes.find((w) => w.id === panel.id) : undefined;
  const adding = panel?.kind === 'newWish';
  const bottom = insets.bottom + (Platform.OS === 'web' ? 104 : 96);
  const compactTop = narrow && panel != null;

  return (
    <View style={styles.root}>
      <TravelMap
        heat={heat}
        visited={countries.map((c) => c.code)}
        mode={mode}
        topInset={insets.top + space.lg + cardHeight}
        bottomInset={narrow && panel ? 360 : 90}
        focus={focus}
        photos={shownPhotos}
        route={route}
        routeColor={onlyTrip ? colors[onlyTrip] : undefined}
        fitPhotos={onlyTrip != null && !focus}
        selectedPhoto={selected}
        wishes={wishes.map((w) => ({ id: w.id, lat: w.lat, lon: w.lon, title: w.title }))}
        selectedWish={openWish?.id ?? null}
        draft={panel?.kind === 'newWish' ? panel.draft : null}
        picking={adding}
        onPress={(p) => {
          if (!adding) return;
          setDraft(p);
          // En el móvil el panel tapa la mitad de abajo: se centra el pin en lo que queda a la vista.
          if (narrow) setFocus({ lat: p.lat, lon: p.lon, zoom: view?.zoom ?? 12 });
        }}
        onPhotoGroup={openGroup}
        onWishPress={(id) => (setPanelError(null), setPanel({ kind: 'wish', id, editing: false, sure: false }))}
        onViewportChange={onViewportChange}
        dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }}
      />

      <View style={[styles.overlay, { top: insets.top + space.lg }]} pointerEvents="box-none">
        <View style={[styles.card, compactTop && styles.cardCompact]} onLayout={(e) => setCardHeight(Math.round(e.nativeEvent.layout.height))}>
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
          {invites > 0 && (
            <Pressable accessibilityRole="link" onPress={() => router.push('/viajes')} style={styles.invite}>
              <T v="small" style={{ color: color.accent, fontWeight: '700' }}>
                {invites === 1 ? 'Te han invitado a un viaje' : `Te han invitado a ${invites} viajes`} · Ver ›
              </T>
            </Pressable>
          )}
          {highlighted && (
            <View style={[styles.only, { borderColor: colors[highlighted.id] ?? color.accent }]}>
              <View style={[styles.swatch, { backgroundColor: colors[highlighted.id] ?? color.accent }]} />
              <T v="small" numberOfLines={1} style={{ flex: 1, color: color.ink, fontWeight: '600' }}>
                Solo «{highlighted.title}»
              </T>
              <Pressable accessibilityRole="button" onPress={() => (setOnlyTrip(null), setFocus(null))} hitSlop={10}>
                <T v="small" style={{ color: color.sea, fontWeight: '700' }}>
                  Ver todos
                </T>
              </Pressable>
            </View>
          )}
          {!compactTop && (
            <>
              <View style={styles.stats}>
                <Figure value={countries.length} label={countries.length === 1 ? 'país' : 'países'} />
                <Figure value={trips.length} label={trips.length === 1 ? 'viaje' : 'viajes'} />
                <Figure value={wishes.length} label={wishes.length === 1 ? 'pendiente' : 'pendientes'} />
              </View>
              <View style={styles.segment}>
                <Segment label="Por fotos" active={mode === 'heat'} onPress={() => setMode('heat')} />
                <Segment label="Por países" active={mode === 'countries'} onPress={() => setMode('countries')} />
              </View>
              {mode === 'heat' && !onlyTrip && <PeriodChips periods={periods} value={periodKey} onChange={choosePeriod} />}
              {mode === 'heat' && photos.length === 0 && (
                <T v="small">Crea un viaje con unas pocas fotos y aparecerán aquí como puntos.</T>
              )}
              <View style={styles.actions}>
                <Button label="Añadir sitio pendiente" kind="quiet" onPress={() => (setPanelError(null), setPanel({ kind: 'newWish', draft: null, suggested: '' }))} />
                {photos.length === 0 && <Button label="Nuevo viaje" kind="quiet" onPress={() => router.push('/viaje/nuevo')} />}
              </View>
            </>
          )}
        </View>
      </View>

      {adding && (
        <View style={[styles.hint, { top: insets.top + (compactTop ? 96 : space.lg) }]} pointerEvents="none">
          <T v="small" style={{ color: color.surface, fontWeight: '600' }}>
            {panel.draft ? 'Toca otra vez o arrastra la chincheta para afinar' : 'Toca en el mapa el sitio al que queréis ir'}
          </T>
        </View>
      )}

      {panel && (
        <View style={[styles.overlay, styles.bottomOverlay, { bottom }]} pointerEvents="box-none">
          <View style={[styles.card, styles.sheet]}>
            <ScrollView style={{ maxHeight: narrow ? 330 : 480 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">
              {panel.kind === 'group' && (
                <>
                  <PanelHead
                    title={panel.place ?? (panel.photos[0]?.country ? countryName(panel.photos[0].country) : 'Fotos de esta zona')}
                    subtitle={`${nf.format(panel.group.total)} fotos${panel.group.total > panel.group.ids.length ? ` · se muestran ${panel.group.ids.length}` : ''}`}
                    onClose={() => setPanel(null)}
                  />
                  {panel.error && (
                    <T v="small" style={{ color: color.danger }}>
                      {panel.error}
                    </T>
                  )}
                  <View style={styles.thumbs}>
                    {panel.photos.map((p, i) => (
                      <Pressable
                        key={p.id}
                        onPress={() => setViewer({ photos: panel.photos, index: i })}
                        style={(s) => [styles.thumb, isActive(s) && { opacity: 0.85 }]}>
                        <Thumb photo={p} />
                        <T v="small" numberOfLines={1} style={styles.thumbDate}>
                          {DAY.format(p.takenAt)}
                        </T>
                      </Pressable>
                    ))}
                  </View>
                  <Button
                    label="Acercar el mapa aquí"
                    kind="quiet"
                    onPress={() => setFocus({ lat: panel.group.lat, lon: panel.group.lon, zoom: Math.min(17, panel.group.expandZoom + 0.5) })}
                  />
                </>
              )}

              {panel.kind === 'newWish' && (
                <>
                  <PanelHead title="Nuevo sitio pendiente" subtitle="Un lugar al que os gustaría ir" onClose={() => setPanel(null)} />
                  <PlaceSearch
                    onPick={(r) => {
                      setDraft({ lat: r.lat, lon: r.lon }, r.name);
                      setFocus({ lat: r.lat, lon: r.lon, zoom: 12 });
                    }}
                  />
                  {panel.draft ? (
                    <WishForm
                      key={`${panel.draft.lat},${panel.draft.lon}`}
                      initialTitle=""
                      initialNote=""
                      titlePlaceholder={panel.suggested}
                      busy={busy}
                      onCancel={() => setPanel(null)}
                      onSave={(title, note) =>
                        run(async () => {
                          const w = await repo.addWish({ title, note: note || null, ...panel.draft! });
                          setWishes((ws) => [w, ...ws]);
                          setPanel({ kind: 'wish', id: w.id, editing: false, sure: false });
                        })
                      }
                    />
                  ) : (
                    <T v="small">Búscalo por su nombre o tócalo en el mapa.</T>
                  )}
                </>
              )}

              {panel.kind === 'wish' && openWish && (
                <>
                  <PanelHead title={openWish.title} subtitle="Sitio pendiente" onClose={() => setPanel(null)} />
                  {panel.editing ? (
                    <WishForm
                      initialTitle={openWish.title}
                      initialNote={openWish.note ?? ''}
                      busy={busy}
                      onCancel={() => setPanel({ ...panel, editing: false })}
                      onSave={(title, note) =>
                        run(async () => {
                          await repo.updateWish(openWish.id, { title, note: note || null });
                          setWishes((ws) => ws.map((w) => (w.id === openWish.id ? { ...w, title, note: note.trim() || null } : w)));
                          setPanel({ ...panel, editing: false });
                        })
                      }
                    />
                  ) : (
                    <>
                      {openWish.note ? <T v="body">{openWish.note}</T> : <T v="small">Sin nota.</T>}
                      <View style={styles.actions}>
                        <Button label="Editar" kind="quiet" onPress={() => setPanel({ ...panel, editing: true })} />
                        <Button
                          label={panel.sure ? '¿Seguro? Pulsa otra vez' : 'Quitar de pendientes'}
                          kind={panel.sure ? 'danger' : 'quiet'}
                          busy={busy}
                          onPress={() =>
                            panel.sure
                              ? run(async () => {
                                  await repo.deleteWish(openWish.id);
                                  setWishes((ws) => ws.filter((w) => w.id !== openWish.id));
                                  setPanel(null);
                                })
                              : setPanel({ ...panel, sure: true })
                          }
                        />
                      </View>
                    </>
                  )}
                </>
              )}

              {panelError && (
                <T v="small" style={{ color: color.danger }}>
                  {panelError}
                </T>
              )}
            </ScrollView>
          </View>
        </View>
      )}

      <PhotoViewer
        photos={viewer.photos}
        index={viewer.index}
        onIndex={(index) => {
          setViewer((v) => ({ ...v, index }));
          if (index != null) setSelected(viewer.photos[index]?.id ?? null);
        }}
        caption={tripTitle}
        onChangeDate={async (p, takenAt) => {
          await repo.setPhotoDate(p.id, takenAt);
          setViewer((v) => ({ ...v, photos: v.photos.map((x) => (x.id === p.id ? { ...x, takenAt } : x)) }));
          setPanel((s) => (s?.kind === 'group' ? { ...s, photos: s.photos.map((x) => (x.id === p.id ? { ...x, takenAt } : x)) } : s));
          await reload();
        }}
        actions={(p) => [
          ...(p.tripId ? [{ label: 'Ver el viaje', onPress: () => (setViewer({ photos: [], index: null }), router.push({ pathname: '/viaje/[id]', params: { id: p.tripId! } })) }] : []),
          ...(p.tripId && onlyTrip !== p.tripId
            ? [
                {
                  label: 'Solo este viaje en el mapa',
                  onPress: () => {
                    setViewer({ photos: [], index: null });
                    setPanel(null);
                    setFocus(null);
                    setOnlyTrip(p.tripId!);
                  },
                },
              ]
            : []),
          ...(p.lat != null
            ? [
                {
                  label: 'Ver en el mapa',
                  onPress: () => {
                    setViewer({ photos: [], index: null });
                    setPanel(null);
                    setSelected(p.id);
                    setFocus({ lat: p.lat!, lon: p.lon!, zoom: 16 });
                  },
                },
              ]
            : []),
        ]}
      />
    </View>
  );
}

function PanelHead({ title, subtitle, onClose }: { title: string; subtitle: string; onClose: () => void }) {
  return (
    <View style={styles.titleRow}>
      <View style={{ flex: 1 }}>
        <T v="heading" style={{ fontSize: 20, lineHeight: 26 }} numberOfLines={2}>
          {title}
        </T>
        <T v="small">{subtitle}</T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} hitSlop={12}>
        <T v="body" style={{ color: color.inkSoft, fontSize: 24 }}>
          ×
        </T>
      </Pressable>
    </View>
  );
}

/** Miniatura de una foto (o un marcador si es un sitio sin foto). */
function Thumb({ photo }: { photo: TripPhoto }) {
  const uri = photo.thumbUrl ?? photo.url;
  if (uri) return <Image source={{ uri }} style={styles.thumbImg} />;
  return (
    <View style={[styles.thumbImg, styles.placeThumb]}>
      <T v="small" numberOfLines={3} style={{ textAlign: 'center', color: color.ink, fontWeight: '600' }}>
        {photo.kind === 'place' ? `📍 ${photo.label ?? 'Sitio'}` : 'Sin imagen'}
      </T>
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
  bottomOverlay: { alignItems: 'flex-end' },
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
  cardCompact: { paddingVertical: space.md, paddingHorizontal: space.lg },
  sheet: { padding: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  badge: { backgroundColor: color.accentSoft, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  stats: { flexDirection: 'row', gap: space.xl },
  segment: { flexDirection: 'row', backgroundColor: color.paper, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.pill },
  segmentActive: { backgroundColor: color.ink },
  invite: { backgroundColor: color.accentSoft, borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: space.md },
  only: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 2,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: space.md,
    backgroundColor: color.surface,
  },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: color.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumb: { width: 92, gap: 2 },
  thumbImg: { width: 92, height: 92, borderRadius: radius.sm },
  placeThumb: { backgroundColor: color.paper, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center', padding: space.xs },
  thumbDate: { fontSize: 12, textAlign: 'center' },
});
