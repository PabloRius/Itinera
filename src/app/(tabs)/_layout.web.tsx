import { TabList, Tabs, TabSlot, TabTrigger, type TabListProps, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, radius, space } from '@/ui/theme';

/** En web: barra flotante abajo, igual en móvil y en ordenador. */
export default function TabsLayout() {
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <Bar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Mapa</TabButton>
          </TabTrigger>
          <TabTrigger name="viajes" href="/viajes" asChild>
            <TabButton>Viajes</TabButton>
          </TabTrigger>
          <TabTrigger name="descubrir" href="/descubrir" asChild>
            <TabButton>Descubrir</TabButton>
          </TabTrigger>
          <TabTrigger name="fotos" href="/fotos" asChild>
            <TabButton>Fotos</TabButton>
          </TabTrigger>
        </Bar>
      </TabList>
    </Tabs>
  );
}

/** Los TabTrigger deben ser hijos directos de lo que recibe TabList. */
function Bar({ children, style, ...props }: TabListProps) {
  return (
    <View {...props} style={styles.wrap} pointerEvents="box-none">
      <View style={styles.bar}>{children}</View>
    </View>
  );
}

function TabButton({
  children,
  isFocused,
  ...props
}: Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>) {
  return (
    <Pressable {...props} style={[styles.tab, isFocused && styles.tabActive]}>
      <Text style={[styles.tabText, isFocused && styles.tabTextActive]}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: space.xl, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    boxShadow: '0 6px 24px rgba(31, 43, 41, 0.12)',
  },
  tab: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: radius.pill },
  tabActive: { backgroundColor: color.ink },
  tabText: { fontSize: 16, fontWeight: '600', color: color.inkSoft },
  tabTextActive: { color: color.surface },
});
