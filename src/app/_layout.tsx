import { Fraunces_400Regular_Italic, Fraunces_600SemiBold, useFonts } from '@expo-google-fonts/fraunces';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { LibraryProvider } from '@/lib/library';
import { color } from '@/ui/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Fraunces_600SemiBold, Fraunces_400Regular_Italic });
  return (
    <AuthProvider>
      <LibraryProvider>
        <StatusBar style="dark" />
        <RootStack ready={fontsLoaded} />
      </LibraryProvider>
    </AuthProvider>
  );
}

function RootStack({ ready }: { ready: boolean }) {
  const { mode, session, loading } = useAuth();
  const signedIn = mode === 'demo' || session != null;
  const done = ready && !loading;

  useEffect(() => {
    if (done) SplashScreen.hideAsync();
  }, [done]);
  if (!done) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.paper } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="viaje/nuevo"
          options={{ headerShown: true, title: '', headerBackTitle: 'Volver', headerTransparent: true, headerTintColor: color.ink }}
        />
        <Stack.Screen
          name="viaje/[id]"
          options={{
            headerShown: true,
            title: '',
            headerBackTitle: 'Viajes',
            headerTransparent: true,
            headerTintColor: color.ink,
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="entrar" />
      </Stack.Protected>
    </Stack>
  );
}
