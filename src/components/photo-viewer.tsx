import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { countryName } from '@/lib/geo/countries';
import { moveToDay, toDayKey } from '@/lib/trips/dates';
import type { TripPhoto } from '@/lib/types';
import { Button, isActive, T } from '@/ui/primitives';
import { errorText } from '@/lib/errors';
import { color, radius, space } from '@/ui/theme';

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export type ViewerAction = { label: string; kind?: 'primary' | 'quiet' | 'danger'; onPress: () => void };

/**
 * Foto a pantalla completa, con flechas si hay varias (las de un mismo sitio del mapa o de un viaje).
 * Las acciones las decide cada pantalla.
 */
export function PhotoViewer({
  photos,
  index,
  onIndex,
  caption,
  actions,
  onChangeDate,
}: {
  photos: TripPhoto[];
  index: number | null;
  onIndex: (i: number | null) => void;
  caption?: (p: TripPhoto) => string | null;
  actions?: (p: TripPhoto) => ViewerAction[];
  onChangeDate?: (p: TripPhoto, takenAt: number) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const photo = index != null ? photos[index] : undefined;
  if (!photo || index == null) return null;
  const close = () => onIndex(null);
  const many = photos.length > 1;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={[styles.root, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Cerrar" />
        <View style={styles.stage} pointerEvents="box-none">
          {photo.url ? (
            <Image source={{ uri: photo.url }} style={styles.big} resizeMode="contain" />
          ) : photo.kind === 'place' ? (
            <View style={{ alignItems: 'center', gap: space.sm }} pointerEvents="none">
              <T v="hero" style={{ color: color.surface, fontSize: 48, lineHeight: 56 }}>
                📍
              </T>
              <T v="title" style={{ color: color.surface, textAlign: 'center' }}>
                {photo.label ?? 'Sitio sin foto'}
              </T>
            </View>
          ) : (
            <T v="body" style={{ color: color.surface, textAlign: 'center' }}>
              Esta foto no tiene imagen guardada.
            </T>
          )}
          {many && (
            <>
              <Arrow side="left" disabled={index === 0} onPress={() => onIndex(index - 1)} />
              <Arrow side="right" disabled={index === photos.length - 1} onPress={() => onIndex(index + 1)} />
            </>
          )}
        </View>
        <Details
          key={photo.id}
          photo={photo}
          counter={many ? `${index + 1} de ${photos.length}` : null}
          caption={caption?.(photo) ?? null}
          actions={[...(actions?.(photo) ?? []), { label: 'Cerrar', kind: 'quiet', onPress: close }]}
          onChangeDate={onChangeDate}
        />
      </View>
    </Modal>
  );
}

function Details({
  photo,
  counter,
  caption,
  actions,
  onChangeDate,
}: {
  photo: TripPhoto;
  counter: string | null;
  caption: string | null;
  actions: ViewerAction[];
  onChangeDate?: (p: TripPhoto, takenAt: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveDate = async () => {
    const t = editing ? moveToDay(photo.takenAt, editing) : null;
    if (t == null || !onChangeDate) return;
    setBusy(true);
    setError(null);
    try {
      await onChangeDate(photo, t);
      setEditing(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.bar}>
      {caption && (
        <T v="heading" style={{ color: color.surface, textAlign: 'center' }}>
          {caption}
        </T>
      )}
      <T v="small" style={{ color: color.surface, textAlign: 'center' }}>
        {counter ? `${counter} · ` : ''}
        {DATE.format(photo.takenAt)}
        {photo.country ? ` · ${countryName(photo.country)}` : photo.lat == null ? ' · sin lugar' : ''}
      </T>
      {editing != null ? (
        <View style={styles.dateBox}>
          <DateField label="Día" value={editing} onChange={setEditing} />
          <View style={styles.actions}>
            <Button label="Guardar fecha" onPress={saveDate} busy={busy} />
            <Button label="Cancelar" kind="quiet" onPress={() => setEditing(null)} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          {onChangeDate && <Button onDark label="Cambiar fecha" kind="quiet" onPress={() => setEditing(toDayKey(photo.takenAt))} />}
          {actions.map((a) => (
            <Button onDark key={a.label} label={a.label} kind={a.kind ?? 'quiet'} onPress={a.onPress} />
          ))}
        </View>
      )}
      {error && (
        <T v="small" style={{ color: '#F2B8A8', textAlign: 'center' }}>
          {error}
        </T>
      )}
    </View>
  );
}

function Arrow({ side, disabled, onPress }: { side: 'left' | 'right'; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Foto anterior' : 'Foto siguiente'}
      disabled={disabled}
      onPress={onPress}
      style={(s) => [styles.arrow, side === 'left' ? { left: 0 } : { right: 0 }, disabled && { opacity: 0.25 }, isActive(s) && { opacity: 0.8 }]}>
      <T v="title" style={{ color: color.ink, lineHeight: 30 }}>
        {side === 'left' ? '‹' : '›'}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(20,26,25,.94)', paddingHorizontal: space.lg, gap: space.lg },
  stage: { flex: 1, justifyContent: 'center' },
  big: { flex: 1, width: '100%' },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -26,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { alignItems: 'center', gap: space.md },
  dateBox: { gap: space.md, alignItems: 'center', backgroundColor: color.surface, padding: space.lg, borderRadius: radius.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, justifyContent: 'center' },
});
