import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { TripInvite } from '@/lib/data/repo';
import { errorText } from '@/lib/errors';
import { useLibrary } from '@/lib/library';
import { formatDateRange } from '@/lib/trips/build';
import { Button, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

/** Invitaciones pendientes a viajes de otras personas: aceptar o «no, gracias». */
export function InvitesBox() {
  const { repo, data, reload } = useLibrary();
  const router = useRouter();
  const [invites, setInvites] = useState<TripInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    repo.invites().then(
      (i) => live && setInvites(i),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [repo, data]);

  if (invites.length === 0) return null;

  async function answer(inv: TripInvite, accept: boolean) {
    const key = `${inv.ownerId}/${inv.tripId}`;
    setBusy(key);
    setError(null);
    try {
      if (accept) await repo.acceptInvite(inv);
      else await repo.declineInvite(inv);
      setInvites((l) => l.filter((x) => x !== inv));
      await reload();
      if (accept) router.push({ pathname: '/viaje/[id]', params: { id: inv.tripId } });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: space.sm }}>
      {invites.map((inv) => {
        const key = `${inv.ownerId}/${inv.tripId}`;
        return (
          <View key={key} style={styles.box}>
            <T v="label" style={{ color: color.accent }}>
              Invitación
            </T>
            <T v="heading">«{inv.title}»</T>
            <T v="small">
              {inv.from} quiere compartir contigo este viaje ({formatDateRange(inv.startAt, inv.endAt)}). Si aceptas, lo
              verás en tu mapa y podréis añadir fotos juntos.
            </T>
            <View style={styles.actions}>
              <Button label="Aceptar" busy={busy === key} onPress={() => answer(inv, true)} />
              <Button label="No, gracias" kind="quiet" onPress={() => answer(inv, false)} />
            </View>
          </View>
        );
      })}
      {error && (
        <T v="small" style={{ color: color.danger }}>
          {error}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.sm,
    backgroundColor: color.surface,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: color.accentSoft,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xs },
});
