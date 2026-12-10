import { NativeTabs } from 'expo-router/native-tabs';

import { color } from '@/ui/theme';

export default function TabsLayout() {
  return (
    <NativeTabs backgroundColor={color.surface} tintColor={color.accent} labelStyle={{ color: color.inkSoft }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Mapa</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="viajes">
        <NativeTabs.Trigger.Label>Viajes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'suitcase', selected: 'suitcase.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="descubrir">
        <NativeTabs.Trigger.Label>Descubrir</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'safari', selected: 'safari.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="fotos">
        <NativeTabs.Trigger.Label>Fotos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'photo.on.rectangle', selected: 'photo.fill.on.rectangle.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
