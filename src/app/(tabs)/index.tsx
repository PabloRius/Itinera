import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoViewer } from '@/components/photo-viewer';
import TravelMap, { type MapFocus, type PhotoGroup, type Viewport } from '@/components/travel-map';
import { useAuth } from '@/lib/auth';
import { countryName } from '@/lib/geo/countries';
import { placeName } from '@/lib/geo/nominatim';
import { useLibrary } from '@/lib/library';
import type { HeatPoint, MapPhoto, TripPhoto } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { errorText } from '@/lib/errors';
import { color, radius, space } from '@/ui/theme';

/** A partir de este zoom el calor se pinta foto a foto. */
const FINE_ZOOM = 8;
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

type Sheet = { group: PhotoGroup; photos: TripPhoto[] | null; place: string | null; error: string | null };

export default function MapScreen() {
  const { data, repo, reload } = useLibrary();
  const { mode: authMode } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = width < 700;
  const [mode, setMode] = useState<'heat' | 'countries'>('heat');
  const [view, setView] = useState<Viewport | null>(null);
  const [fineHeat, setFineHeat] = useState<HeatPoint[] | null>(null);
  const [photos, setPhotos] = useState<MapPhoto[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [viewer, setViewer] = useState<{ photos: TripPhoto[]; index: number | null }>({ photos: [], index: null });
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const heatReq = useRef(0);
  const groupReq = useRef(0);
  const { stats, trips, countries } = data;

  // Los puntos se recargan cuando cambian los datos (viaje nuevo, foto movida…).
  useEffect(() => {
    let live = true;
    repo.mapPhotos().then(
      (p) => live && setPhotos(p),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [repo, data]);

  function onViewportChange(v: Viewport) {
    setView(v);
    const req = ++heatReq.current;
    if (v.zoom >= FINE_ZOOM) {
      repo.heatIn(v).then(
        (h) => req === heatReq.current && setFineHeat(h),
        () => undefined,
      );
    } else {
      setFineHeat(null);
    }
  }

  async function openGroup(group: PhotoGroup) {
    const req = ++groupReq.current;
    setSelected(null);
    try {
      const list = await repo.photosByIds(group.ids);
      if (req !== groupReq.current) return;
      if (group.total === 1 && list.length === 1) {
        setSheet(null);
        setSelected(list[0].id);
        setViewer({ photos: list, index: 0 });
        return;
      }
      setSheet({ group, photos: list, place: null, error: null });
      const name = await placeName([{ lat: group.lat, lon: group.lon }]).catch(() => null);
      if (req === groupReq.current) setSheet((s) => (s ? { ...s, place: name } : s));
    } catch (e) {
      if (req === groupReq.current) setSheet({ group, photos: [], place: null, error: errorText(e) });
    }
  }

  const tripTitle = (p: TripPhoto) => trips.find((t) => t.id === p.tripId)?.title ?? null;
  const zoomed = (view?.zoom ?? 0) >= FINE_ZOOM;
  const bottom = insets.bottom + (Platform.OS === 'web' ? 104 : 96);

  return (
    <View style={styles.root}>
      <TravelMap
        heat={zoomed && fineHeat ? fineHeat : data.heat}
        visited={countries.map((c) => c.code)}
        mode={mode}
        topInset={200}
        bottomInset={narrow && sheet ? 340 : 0}
        focus={focus}
        photos={mode === 'heat' ? photos : []}
        selectedPhoto={selected}
        onPhotoGroup={openGroup}
        onViewportChange={onViewportChange}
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
          {!(narrow && sheet) && (
            <>
              <View style={styles.stats}>
                <Figure value={countries.length} label={countries.length === 1 ? 'país' : 'países'} />
                <Figure value={trips.length} label={trips.length === 1 ? 'viaje' : 'viajes'} />
                <Figure value={stats.geo} label="fotos con lugar" />
              </View>
              <View style={styles.segment}>
                <Segment label="Por fotos" active={mode === 'heat'} onPress={() => setMode('heat')} />
                <Segment label="Por países" active={mode === 'countries'} onPress={() => setMode('countries')} />
              </View>
              {mode === 'heat' &&
                (photos.length > 0 ? (
                  <T v="small">Toca un punto para ver sus fotos. Al alejar el mapa, las fotos cercanas se juntan en un círculo con su número.</T>
                ) : (
                  <View style={{ gap: space.md }}>
                    <T v="small">Crea un viaje con unas pocas fotos y aparecerán aquí como puntos.</T>
                    <Button label="Nuevo viaje" kind="quiet" onPress={() => router.push('/viaje/nuevo')} />
                  </View>
                ))}
            </>
          )}
        </View>
      </View>

      {sheet && (
        <View style={[styles.overlay, styles.bottomOverlay, { bottom }]} pointerEvents="box-none">
          <View style={[styles.card, styles.sheet]}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <T v="heading" style={{ fontSize: 20, lineHeight: 26 }} numberOfLines={1}>
                  {sheet.place ?? (sheet.photos?.[0]?.country ? countryName(sheet.photos[0].country) : 'Fotos de esta zona')}
                </T>
                <T v="small">
                  {nf.format(sheet.group.total)} fotos
                  {sheet.group.total > sheet.group.ids.length ? ` · se muestran ${sheet.group.ids.length}` : ''}
                </T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setSheet(null)} hitSlop={12}>
                <T v="body" style={{ color: color.inkSoft, fontSize: 24 }}>
                  ×
                </T>
              </Pressable>
            </View>
            {sheet.error && (
              <T v="small" style={{ color: color.danger }}>
                {sheet.error}
              </T>
            )}
            <ScrollView style={{ maxHeight: narrow ? 210 : 320 }} contentContainerStyle={styles.thumbs}>
              {(sheet.photos ?? []).map((p, i) => (
                <Pressable
                  key={p.id}
                  onPress={() => setViewer({ photos: sheet.photos ?? [], index: i })}
                  style={(s) => [styles.thumb, isActive(s) && { opacity: 0.85 }]}>
                  {p.url ? <Image source={{ uri: p.url }} style={styles.thumbImg} /> : <View style={[styles.thumbImg, { backgroundColor: color.line }]} />}
                  <T v="small" numberOfLines={1} style={styles.thumbDate}>
                    {DAY.format(p.takenAt)}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
            <Button
              label="Acercar el mapa aquí"
              kind="quiet"
              onPress={() => setFocus({ lat: sheet.group.lat, lon: sheet.group.lon, zoom: Math.min(17, sheet.group.expandZoom + 0.5) })}
            />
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
          setSheet((s) => (s?.photos ? { ...s, photos: s.photos.map((x) => (x.id === p.id ? { ...x, takenAt } : x)) } : s));
          await reload();
        }}
        actions={(p) => [
          ...(p.tripId ? [{ label: 'Ver el viaje', onPress: () => (setViewer({ photos: [], index: null }), router.push({ pathname: '/viaje/[id]', params: { id: p.tripId! } })) }] : []),
          ...(p.lat != null
            ? [
                {
                  label: 'Ver en el mapa',
                  onPress: () => {
                    setViewer({ photos: [], index: null });
                    setSheet(null);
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
  sheet: { padding: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  badge: { backgroundColor: color.accentSoft, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  stats: { flexDirection: 'row', gap: space.xl },
  segment: { flexDirection: 'row', backgroundColor: color.paper, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.pill },
  segmentActive: { backgroundColor: color.ink },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumb: { width: 92, gap: 2 },
  thumbImg: { width: 92, height: 92, borderRadius: radius.sm },
  thumbDate: { fontSize: 12, textAlign: 'center' },
});
