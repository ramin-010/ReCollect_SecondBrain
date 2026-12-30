// The app's root: the fonts, the look, the kept data, who is signed in, and the two worlds a
// person can be in (signed in: the tabs and their inner pages; signed out: the sign-in screen).
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Literata_400Regular } from '@expo-google-fonts/literata/400Regular';
import { Literata_400Regular_Italic } from '@expo-google-fonts/literata/400Regular_Italic';
import { Literata_500Medium } from '@expo-google-fonts/literata/500Medium';
import { Literata_600SemiBold } from '@expo-google-fonts/literata/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { View } from 'react-native';
import { chat } from '@/chat/store';
import { DataProvider } from '@/data/query';
import { SessionProvider, useSession } from '@/data/session';
import { PhoneSide } from '@/device/PhoneSide';
import { ToastHost } from '@/parts/Toast';
import { ThemeProvider, useStill, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Worlds() {
  const { c, mode } = useTheme();
  const still = useStill();
  const { state } = useSession();
  const signedIn = state.status === 'in';

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.ground).catch(() => undefined);
  }, [c.ground]);
  // Signed out: nothing of the last person's chat stays in memory either.
  useEffect(() => {
    if (state.status === 'out') chat.reset();
  }, [state.status]);

  if (state.status === 'loading') return <View style={{ flex: 1, backgroundColor: c.ground }} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground }, animation: still ? 'none' : 'slide_from_right', animationDuration: 160 }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="doc/[id]" />
          <Stack.Screen name="chats" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="look" />
          <Stack.Screen name="wallpaper" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <PhoneSide /> : null}
      <ToastHost />
    </View>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Literata_400Regular,
    Literata_400Regular_Italic,
    Literata_500Medium,
    Literata_600SemiBold,
  });
  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <ThemeProvider>
      <DataProvider>
        <SessionProvider>
          <Worlds />
        </SessionProvider>
      </DataProvider>
    </ThemeProvider>
  );
}
