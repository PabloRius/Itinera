import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import TravelMap from '@/components/travel-map';
import { countryName, loadCountryIndex, type CountryIndex } from '@/lib/geo/countries';
import { suggestNeighbors } from '@/lib/geo/suggest';
import { useLibrary } from '@/lib/library';
import { Button, Card, nf, Screen, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

const YEAR = new Intl.DateTimeFormat('es-ES', { year: 'numeric' });

export default function DiscoverScreen() {
  const { data } = useLibrary();
  const router = useRouter();
  const [index, setIndex] = useState<CountryIndex | null>(null);
  useEffect(() => {
    loadCountryIndex().then(setIndex);
  }, []);

  const visited = data.countries;
  const suggestions = useMemo(() => (index ? suggestNeighbors(visited, index.neighbors) : []), [index, visited]);
  const visitedCodes = useMemo(() => visited.map((c) => c.code), [visited]);
  const suggestedCodes = useMemo(() => suggestions.map((s) => s.code), [suggestions]);

  return (
    <Screen>
      <T v="hero">Descubrir</T>
      <T v="small">
        Habéis pisado {visited.length} {visited.length === 1 ? 'país' : 'países'}. En el mapa, en color los conocidos y con
        línea discontinua los que están a un paso.
      </T>

      <View style={styles.map}>
        <TravelMap
          heat={data.heat}
          visited={visitedCodes}
          suggested={suggestedCodes}
          mode="countries"
          dom={{ style: StyleSheet.absoluteFill, scrollEnabled: false }}
        />
      </View>

      <Card style={styles.zone}>
        <T v="heading">Rincones que os faltan</T>
        <T v="small">
          Dentro de un país o de una comarca que ya conocéis: acerca el mapa a la zona y pulsa «¿Qué nos falta aquí?».
          Os enseñamos miradores, playas, pueblos y monumentos lejos de vuestras fotos.
        </T>
        <Button label="Ir al mapa" kind="quiet" onPress={() => router.navigate('/')} />
      </Card>

      {suggestions.length > 0 && (
        <>
          <T v="title" style={{ marginTop: space.lg }}>
            A un paso
          </T>
          <T v="small">Países sin explorar que hacen frontera con los que ya conocéis.</T>
          <View style={styles.grid}>
            {suggestions.map((s) => (
              <Card key={s.code} style={styles.suggestion}>
                <T v="heading">{countryName(s.code)}</T>
                <T v="small">Junto a {s.via.map(countryName).join(', ')}</T>
              </Card>
            ))}
          </View>
        </>
      )}

      {visited.length > 0 && (
        <>
          <T v="title" style={{ marginTop: space.lg }}>
            Donde habéis estado
          </T>
          <View>
            {visited.map((c) => (
              <View key={c.code} style={styles.row}>
                <T v="body" style={{ flex: 1 }}>
                  {countryName(c.code)}
                </T>
                <T v="small">
                  desde {YEAR.format(c.firstAt)} · {nf.format(c.photos)} fotos
                </T>
              </View>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  zone: { gap: space.md, marginTop: space.lg },
  map: {
    height: 340,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: color.mapSea,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  suggestion: { flexGrow: 1, flexBasis: 220, padding: space.lg, gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
});
