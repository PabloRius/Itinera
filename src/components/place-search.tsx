import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { searchPlaces, type PlaceResult } from '@/lib/geo/nominatim';
import { isActive, T } from '@/ui/primitives';
import { errorText } from '@/lib/errors';
import { color, radius, space } from '@/ui/theme';

/** Buscar un sitio por nombre («Punta de la Banya», «Riumar»…) y elegirlo de una lista. */
export function PlaceSearch({ onPick }: { onPick: (p: PlaceResult) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (q.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      setResults(await searchPlaces(q));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={q}
          onChangeText={setQ}
          placeholder="Buscar un sitio por su nombre"
          placeholderTextColor={color.inkFaint}
          returnKeyType="search"
          onSubmitEditing={run}
        />
        <Pressable accessibilityRole="button" onPress={run} style={(s) => [styles.go, isActive(s) && { opacity: 0.8 }]}>
          {busy ? <ActivityIndicator color={color.surface} /> : <T v="small" style={styles.goText}>Buscar</T>}
        </Pressable>
      </View>
      {error && (
        <T v="small" style={{ color: color.danger }}>
          {error}
        </T>
      )}
      {results && results.length === 0 && <T v="small">No hemos encontrado ese sitio. Prueba con otro nombre o toca en el mapa.</T>}
      {results?.map((r, i) => (
        <Pressable
          key={`${r.lat},${r.lon},${i}`}
          onPress={() => {
            onPick(r);
            setResults(null);
          }}
          style={(s) => [styles.result, isActive(s) && { backgroundColor: color.paper }]}>
          <T v="body" style={{ fontWeight: '600' }}>
            {r.name}
          </T>
          <T v="small" numberOfLines={1}>
            {r.detail}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
    color: color.ink,
  },
  go: { backgroundColor: color.ink, borderRadius: radius.md, paddingHorizontal: space.lg, justifyContent: 'center', minWidth: 84, alignItems: 'center' },
  goText: { color: color.surface, fontWeight: '600' },
  result: { paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
});
