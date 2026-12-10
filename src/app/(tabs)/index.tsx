import { useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import TravelMap, { type MapFocus, type MapPin, type Viewport } from '@/components/travel-map';
import { useAuth } from '@/lib/auth';
import { fetchSpots, rankUnseen, unseenThresholdKm, type Spot } from '@/lib/geo/explore';
import { useLibrary } from '@/lib/library';
import type { HeatPoint } from '@/lib/types';
import { Button, isActive, nf, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

/** A partir de este zoom se ve el detalle de una zona y se puede explorar. */
const ZONE_ZOOM = 8;
const USER_AGENT = Platform.OS === 'web' ? undefined : 'Itinera/0.1 (app familiar de viajes)';

type Explore =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; spots: Spot[] }
  | { status: 'error'; message: string };

export default function MapScreen() {
  const { data, repo } = useLibrary();
  const { mode: authMode } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = width < 700;
  const params = useLocalSearchParams<{ lat?: string; lon?: string; explorar?: string }>();
  const [mode, setMode] = useState<'heat' | 'countries'>('heat');
  const [view, setView] = useState<Viewport | null>(null);
  const [fineHeat, setFineHeat] = useState<HeatPoint[] | null>(null);
  const [explore, setExplore] = useState<Explore>({ status: 'idle' });
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [pendingExplore, setPendingExplore] = useState(false);
  const heatReq = useRef(0);
  const { stats, trips, countries } = data;

  const zoneMode = (view?.zoom ?? 0) >= ZONE_ZOOM;

  // Desde la ficha de un viaje: «¿Qué nos faltó ver aquí?» → volar allí y buscar.
  const { lat, lon, explorar } = params;
  const paramKey = lat && lon ? `${lat},${lon},${explorar ?? ''}` : null;
  const [seenParams, setSeenParams] = useState<string | null>(null);
  if (paramKey !== seenParams) {
    setSeenParams(paramKey);
    if (lat && lon) {
      setPendingExplore(explorar === '1');
      setExplore({ status: 'idle' });
      setFocus({ lat: Number(lat), lon: Number(lon), zoom: 11 });
    }
  }

  async function runExplore(box: Viewport) {
    setExplore({ status: 'loading' });
    setSelected(null);
    try {
      const [spots, visited] = await Promise.all([fetchSpots(box, USER_AGENT), repo.heatIn(box)]);
      setExplore({ status: 'done', spots: rankUnseen(spots, visited, unseenThresholdKm(box)) });
    } catch (e) {
      const message = e instanceof Error && e.message.startsWith('OpenStreetMap') ? e.message : 'No hemos podido consultar el mapa. Revisa la conexión y vuelve a probar.';
      setExplore({ status: 'error', message });
    }
  }

  function onViewportChange(v: Viewport) {
    setView(v);
    const req = ++heatReq.current;
    if (v.zoom >= ZONE_ZOOM) {
      // Al acercarse, el calor se pinta con cada foto en su sitio exacto.
      repo.heatIn(v).then(
        (h) => req === heatReq.current && setFineHeat(h),
        () => undefined,
      );
      if (pendingExplore) {
        setPendingExplore(false);
        runExplore(v);
      }
    } else {
      setFineHeat(null);
    }
  }

  const spots = useMemo(() => (explore.status === 'done' ? explore.spots : []), [explore]);
  const pins = useMemo<MapPin[]>(
    () => spots.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, kind: 'unseen', label: s.name })),
    [spots],
  );

  function pickSpot(s: Spot) {
    setSelected(s.id);
    setFocus({ lat: s.lat, lon: s.lon, zoom: Math.max(view?.zoom ?? 0, 13) });
  }

  const showResults = explore.status !== 'idle';
  // Hueco para la barra de pestañas flotante (web) o la nativa (iOS).
  const bottom = insets.bottom + (Platform.OS === 'web' ? 104 : 96);

  return (
    <View style={styles.root}>
      <TravelMap
        heat={zoneMode && fineHeat ? fineHeat : data.heat}
        visited={countries.map((c) => c.code)}
        mode={mode}
        topInset={narrow && zoneMode ? 250 : 200}
        bottomInset={narrow && explore.status === 'done' ? 330 : 0}
        focus={focus}
        pins={pins}
        selectedPin={selected}
        onPinPress={(id) => {
          const s = spots.find((x) => x.id === id);
          if (s) setSelected(s.id);
        }}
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
          {!zoneMode && (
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
              <T v="small">Acerca el mapa a una zona para descubrir rincones que aún no habéis visto.</T>
            </>
          )}
          {zoneMode && (
            <>
              <T v="small">Buscamos miradores, playas, pueblos y monumentos de esta zona que quedan lejos de vuestras fotos.</T>
              <Button
                label={explore.status === 'done' ? 'Buscar otra vez en esta zona' : '¿Qué nos falta aquí?'}
                busy={explore.status === 'loading'}
                onPress={() => view && runExplore(view)}
              />
            </>
          )}
        </View>
      </View>

      {showResults && (
        <View style={[styles.overlay, styles.bottomOverlay, { bottom }]} pointerEvents="box-none">
          <View style={[styles.card, styles.results]}>
            <View style={styles.titleRow}>
              <T v="heading" style={{ fontSize: 20, lineHeight: 26 }}>
                {explore.status === 'loading'
                  ? 'Buscando…'
                  : explore.status === 'error'
                    ? 'Algo ha fallado'
                    : spots.length
                      ? `${spots.length} ${spots.length === 1 ? 'rincón' : 'rincones'} por ver`
                      : '¡Lo habéis visto todo!'}
              </T>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setExplore({ status: 'idle' })} hitSlop={12}>
                <T v="body" style={{ color: color.inkSoft, fontSize: 22 }}>
                  ×
                </T>
              </Pressable>
            </View>
            {explore.status === 'error' && <T v="small">{explore.message}</T>}
            {explore.status === 'done' && !spots.length && (
              <T v="small">No encontramos sitios conocidos lejos de vuestras fotos. Prueba a mover o alejar el mapa.</T>
            )}
            {spots.length > 0 && (
              <ScrollView style={{ maxHeight: narrow ? 200 : 260 }} contentContainerStyle={{ gap: space.xs }}>
                {spots.map((s, i) => (
                  <SpotRow key={s.id} n={i + 1} spot={s} active={s.id === selected} onPress={() => pickSpot(s)} />
                ))}
              </ScrollView>
            )}
            <T v="small" style={{ color: color.inkFaint, fontSize: 12 }}>
              Datos de OpenStreetMap
            </T>
          </View>
        </View>
      )}
    </View>
  );
}

function SpotRow({ n, spot, active, onPress }: { n: number; spot: Spot; active: boolean; onPress: () => void }) {
  const far =
    spot.nearestKm == null
      ? 'Sin fotos cerca'
      : `A ${spot.nearestKm < 10 ? spot.nearestKm.toFixed(1).replace('.', ',') : Math.round(spot.nearestKm)} km de vuestras fotos`;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => [styles.row, (active || isActive(state)) && { backgroundColor: color.paper }]}>
      <View style={styles.num}>
        <T v="small" style={{ color: color.surface, fontWeight: '700' }}>
          {n}
        </T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" style={{ fontWeight: '600' }} numberOfLines={1}>
          {spot.name}
        </T>
        <T v="small" numberOfLines={1}>
          {spot.kind} · {far}
        </T>
      </View>
      {spot.wikipediaUrl && (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(spot.wikipediaUrl!)} hitSlop={8}>
          <T v="small" style={{ color: color.sea, fontWeight: '600' }}>
            Leer más
          </T>
        </Pressable>
      )}
    </Pressable>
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
  results: { padding: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  badge: { backgroundColor: color.accentSoft, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.sm },
  stats: { flexDirection: 'row', gap: space.xl },
  segment: { flexDirection: 'row', backgroundColor: color.paper, borderRadius: radius.pill, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.pill },
  segmentActive: { backgroundColor: color.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: color.sea, alignItems: 'center', justifyContent: 'center' },
});
