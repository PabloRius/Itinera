import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableStateCallbackType,
  ScrollView, StyleSheet, Text, View, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, MAX_WIDTH, radius, space, type } from './theme';

type Variant = keyof typeof type;

export function T({ v = 'body', style, ...props }: TextProps & { v?: Variant }) {
  return <Text {...props} style={[type[v], style]} />;
}

/** Pantalla con scroll, centrada y con ancho máximo cómodo en ordenador. */
export function Screen({ children, contentStyle }: { children: ReactNode; contentStyle?: ViewStyle }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.screenContent, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + 120 }, contentStyle]}>
      <View style={styles.column}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  onDark,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'quiet' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  /** Sobre fondo oscuro (visor de fotos): botones claros. */
  onDark?: boolean;
}) {
  const fg = kind === 'primary' ? color.surface : kind === 'danger' ? color.danger : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={(state) => [
        styles.button,
        kind === 'primary' && styles.buttonPrimary,
        kind !== 'primary' && styles.buttonQuiet,
        onDark && (kind === 'primary' ? { backgroundColor: color.accent } : { backgroundColor: color.surface, borderColor: color.surface }),
        isActive(state) && { opacity: 0.85 },
        (disabled || busy) && { opacity: 0.5 },
      ]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T v="number">{value}</T>
      <T v="small">{label}</T>
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.line, marginVertical: space.lg }} />;
}

/** Pulsado, o con el ratón encima en web (react-native-web añade `hovered`). */
export function isActive(state: PressableStateCallbackType): boolean {
  return state.pressed || Boolean((state as { hovered?: boolean }).hovered);
}

export const nf = new Intl.NumberFormat('es-ES');

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  screenContent: { paddingHorizontal: space.xl },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: space.lg },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    gap: space.md,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: color.ink },
  buttonQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: color.line },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
