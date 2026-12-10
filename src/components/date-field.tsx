import DateTimePicker from '@react-native-community/datetimepicker';
import { StyleSheet, View } from 'react-native';

import { fromDayKey, toDayKey } from '@/lib/trips/dates';
import { T } from '@/ui/primitives';
import { color, space } from '@/ui/theme';

export type DateFieldProps = {
  label?: string;
  /** 'AAAA-MM-DD' */
  value: string;
  onChange: (value: string) => void;
};

/** Hoy (al abrir la app): no se pueden elegir fechas futuras. */
const TODAY = new Date();

/** Selector de día. En el iPhone, el calendario nativo compacto. */
export function DateField({ label, value, onChange }: DateFieldProps) {
  const ms = fromDayKey(value) ?? TODAY.getTime();
  return (
    <View style={styles.row}>
      {label && (
        <T v="body" style={styles.label}>
          {label}
        </T>
      )}
      <DateTimePicker
        value={new Date(ms)}
        mode="date"
        display="compact"
        locale="es-ES"
        accentColor={color.accent}
        themeVariant="light"
        maximumDate={TODAY}
        onChange={(e, d) => e.type === 'set' && d && onChange(toDayKey(d.getTime()))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { minWidth: 56 },
});
