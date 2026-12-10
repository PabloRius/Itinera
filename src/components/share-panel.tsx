import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import type { ShareResult, TripPerson } from '@/lib/data/repo';
import { errorText } from '@/lib/errors';
import { useLibrary } from '@/lib/library';
import type { Trip } from '@/lib/types';
import { Button, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

const MESSAGES: Record<Exclude<ShareResult, 'ok'>, string> = {
  already: 'Esa persona ya ve este viaje.',
  self: 'Ese es tu propio correo.',
  invalid: 'Revisa el correo: parece que falta algo (por ejemplo, la parte de después de la @).',
  not_owner: 'Solo quien creó el viaje puede compartirlo.',
};

/**
 * Compartir un viaje hecho a mano: el dueño invita por correo y puede quitar a gente;
 * quien está invitado ve con quién lo comparte y puede dejar de verlo.
 */
export function SharePanel({ trip, onLeft }: { trip: Trip; onLeft: () => void }) {
  const { repo, reload } = useLibrary();
  const [people, setPeople] = useState<TripPerson[] | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const guest = trip.sharing === 'guest';

  useEffect(() => {
    let live = true;
    repo.tripPeople(trip.id).then(
      (p) => live && setPeople(p),
      () => live && setPeople([]),
    );
    return () => {
      live = false;
    };
  }, [repo, trip.id]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ text: errorText(e), bad: true });
    } finally {
      setBusy(false);
    }
  }

  const share = () =>
    run(async () => {
      const e = email.trim();
      if (!e) return;
      const res = await repo.shareTrip(trip.id, e);
      if (res !== 'ok') {
        setNotice({ text: MESSAGES[res], bad: true });
        return;
      }
      setEmail('');
      setPeople(await repo.tripPeople(trip.id));
      setNotice({
        text: `Invitación enviada a ${e.toLowerCase()}. Cuando la acepte desde su Itinera podrá ver y editar el viaje. Si te has equivocado de correo, pulsa «Quitar».`,
        bad: false,
      });
      await reload();
    });

  const remove = (p: TripPerson) =>
    run(async () => {
      await repo.removeFromTrip(trip.id, p);
      setSure(null);
      if (p.me) {
        await reload();
        onLeft();
        return;
      }
      setPeople(await repo.tripPeople(trip.id));
      await reload();
    });

  const others = (people ?? []).filter((p) => !p.me);
  const owner = people?.find((p) => p.owner);

  return (
    <View style={styles.box}>
      <T v="heading">{guest ? 'Viaje compartido contigo' : 'Compartir este viaje'}</T>
      {guest ? (
        <T v="small">
          {owner ? `Lo creó ${owner.email}. ` : ''}Puedes cambiar fechas, nombre y lugares, y añadir o quitar fotos.
        </T>
      ) : (
        <T v="small">
          La otra persona recibe una invitación en su Itinera. Hasta que la acepte no ve nada, y puedes quitarla cuando quieras.
        </T>
      )}

      {people == null ? (
        <T v="small">Cargando…</T>
      ) : (
        others.length > 0 && (
          <View style={{ gap: space.xs }}>
            <T v="label">{guest ? 'También lo ven' : 'Lo ven también'}</T>
            {others.map((p) => (
              <View key={p.email} style={styles.person}>
                <View style={{ flex: 1 }}>
                  <T v="body" numberOfLines={1}>
                    {p.email}
                    {p.owner ? ' (lo creó)' : ''}
                  </T>
                  {p.pending && (
                    <T v="small" style={{ color: color.accent }}>
                      Invitación sin aceptar
                    </T>
                  )}
                </View>
                {!guest && (
                  <Button
                    label={sure === p.email ? '¿Seguro?' : 'Quitar'}
                    kind={sure === p.email ? 'danger' : 'quiet'}
                    busy={busy && sure === p.email}
                    onPress={() => (sure === p.email ? remove(p) : setSure(p.email))}
                  />
                )}
              </View>
            ))}
          </View>
        )
      )}

      {!guest && (
        <View style={{ gap: space.sm }}>
          <T v="label">Correo de la otra persona</T>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={(t) => (setEmail(t), setNotice(null))}
            placeholder="nombre@correo.com"
            placeholderTextColor={color.inkFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            inputMode="email"
            onSubmitEditing={share}
          />
          <View style={styles.actions}>
            <Button label="Compartir" onPress={share} busy={busy && sure == null} disabled={!email.trim()} />
          </View>
        </View>
      )}

      {notice && (
        <T v="small" style={{ color: notice.bad ? color.danger : color.sea }}>
          {notice.text}
        </T>
      )}

      {guest && people != null && (
        <View style={styles.actions}>
          <Button
            label={sure === 'me' ? 'Pulsa otra vez para dejar de verlo' : 'Dejar de ver este viaje'}
            kind={sure === 'me' ? 'danger' : 'quiet'}
            busy={busy}
            onPress={() => {
              const me = people.find((p) => p.me);
              if (sure === 'me' && me) remove(me);
              else setSure('me');
            }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.md,
    backgroundColor: color.surface,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: {
    backgroundColor: color.paper,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 18,
    color: color.ink,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
