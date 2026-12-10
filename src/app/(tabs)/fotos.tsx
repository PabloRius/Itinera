import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { createCountryLookup, loadCountryIndex } from '@/lib/geo/countries';
import type { PickedSource, ScanProgress } from '@/lib/import/scan-types';
import { pickLabel, pickSource, sourceDescription } from '@/lib/import/source';
import { useLibrary } from '@/lib/library';
import { Button, Card, Divider, nf, Screen, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

type Phase =
  | { kind: 'idle' }
  | { kind: 'scanning'; label: string; progress: ScanProgress; saved: number }
  | { kind: 'trips'; loaded: number }
  | { kind: 'done'; progress: ScanProgress; added: number; cancelled: boolean }
  | { kind: 'error'; message: string };

export default function PhotosScreen() {
  const { repo, data, reload } = useLibrary();
  const { mode, session, signOut } = useAuth();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null);

  const start = async () => {
    // En web, el selector de carpeta tiene que abrirse en el mismo clic: nada de await antes.
    const picking = pickSource();
    const indexLoading = loadCountryIndex();
    let source: PickedSource | null;
    try {
      source = await picking;
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (!source) return;

    const controller = new AbortController();
    abort.current = controller;
    const empty: ScanProgress = { scanned: 0, total: source.total, dated: 0, withGps: 0 };
    setPhase({ kind: 'scanning', label: source.label, progress: empty, saved: 0 });
    let added = 0;
    let saved = 0;
    try {
      const lookupCountry = createCountryLookup(await indexLoading);
      const progress = await source.scan({
        lookupCountry,
        signal: controller.signal,
        onProgress: (p) => setPhase({ kind: 'scanning', label: source.label, progress: p, saved }),
        onBatch: async (photos) => {
          const r = await repo.addPhotos(photos);
          added += r.added;
          saved += photos.length;
        },
      });
      setPhase({ kind: 'trips', loaded: 0 });
      await repo.rebuildTrips((loaded) => setPhase({ kind: 'trips', loaded }));
      await reload();
      setPhase({ kind: 'done', progress, added, cancelled: controller.signal.aborted });
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      abort.current = null;
    }
  };

  const busy = phase.kind === 'scanning' || phase.kind === 'trips';

  return (
    <Screen>
      <T v="hero">Fotos</T>

      <Card>
        <T v="heading">Añadir fotos</T>
        <T v="small">{sourceDescription}</T>
        {phase.kind === 'scanning' && <ScanStatus {...phase} />}
        {phase.kind === 'trips' && (
          <T v="body">Ordenando en viajes… {phase.loaded > 0 && `(${nf.format(phase.loaded)} fotos)`}</T>
        )}
        {phase.kind === 'done' && (
          <View style={styles.result}>
            <T v="body" style={{ fontWeight: '600' }}>
              {phase.cancelled ? 'Importación detenida.' : 'Listo.'} {nf.format(phase.added)} fotos nuevas.
            </T>
            <T v="small">
              Revisadas {nf.format(phase.progress.scanned)}: {nf.format(phase.progress.withGps)} con lugar,{' '}
              {nf.format(phase.progress.dated - phase.progress.withGps)} solo con fecha y{' '}
              {nf.format(phase.progress.scanned - phase.progress.dated)} sin fecha (no se usan).
            </T>
          </View>
        )}
        {phase.kind === 'error' && (
          <T v="small" style={{ color: color.danger }}>
            Algo ha fallado: {phase.message}
          </T>
        )}
        <View style={styles.actions}>
          {phase.kind === 'scanning' ? (
            <Button label="Detener" kind="quiet" onPress={() => abort.current?.abort()} />
          ) : (
            <Button label={pickLabel} onPress={start} busy={busy} />
          )}
        </View>
        <T v="small" style={{ color: color.inkFaint }}>
          Se puede repetir cuando haya fotos nuevas: las que ya estaban no se duplican.
        </T>
      </Card>

      <Card>
        <T v="heading">Vuestra biblioteca</T>
        <T v="body">
          {nf.format(data.stats.total)} fotos · {nf.format(data.stats.geo)} con lugar · {nf.format(data.trips.length)} viajes
        </T>
        <Divider />
        <T v="heading">Privacidad</T>
        <T v="small">
          Al importar una carpeta, las fotos se quedan en {Platform.OS === 'web' ? 'el ordenador' : 'el teléfono'}: solo
          se guarda la fecha, las coordenadas y el país. Las pocas fotos que añadís a mano a un viaje se guardan en tamaño
          reducido, en un espacio privado que solo ve tu cuenta.
        </T>
        <T v="small" style={{ color: color.inkFaint }}>
          Mapa: © OpenStreetMap, OpenFreeMap y Natural Earth.
        </T>
      </Card>

      <Card>
        <T v="heading">Cuenta</T>
        {mode === 'demo' ? (
          <T v="small">
            Modo de ejemplo: los datos son inventados y lo que importes se pierde al recargar. Configura Supabase (ver README)
            para guardar de verdad.
          </T>
        ) : (
          <>
            <T v="body">{session?.user.email}</T>
            <View style={styles.actions}>
              <Button label="Cerrar sesión" kind="quiet" onPress={signOut} />
            </View>
          </>
        )}
      </Card>
    </Screen>
  );
}

function ScanStatus({ label, progress, saved }: { label: string; progress: ScanProgress; saved: number }) {
  const pct = progress.total ? progress.scanned / progress.total : 0;
  return (
    <View style={{ gap: space.sm }}>
      <T v="body">
        Leyendo «{label}»: {nf.format(progress.scanned)} de {nf.format(progress.total)}
      </T>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
      </View>
      <T v="small">
        {nf.format(progress.withGps)} con lugar · {nf.format(saved)} guardadas
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
  result: { gap: space.xs },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: color.paper, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: color.accent },
});
