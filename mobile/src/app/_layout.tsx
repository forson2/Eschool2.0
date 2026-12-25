import { palette } from '@/constants/theme'; // first: text size and screen colours apply to every style built after it
import {
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_800ExtraBold_Italic,
  Nunito_900Black,
} from '@expo-google-fonts/nunito';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Splash } from '@/components/Splash';
import { IntroProvider } from '@/lib/intro';
import { SessionProvider, useSession } from '@/lib/session';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // the fonts ship inside the app, so this is quick and works offline
  const [fontsLoaded, fontError] = useFonts({
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_800ExtraBold_Italic,
    Nunito_900Black,
  });
  const fontsReady = fontsLoaded || !!fontError;

  // the system splash is plain Eschool blue, like the opening animation, so hiding it shows no change
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  return (
    <SessionProvider>
      <IntroProvider>
        <View style={{ flex: 1, backgroundColor: palette.blue }}>
          {fontsReady ? <RootNavigator /> : null}
        </View>
      </IntroProvider>
    </SessionProvider>
  );
}

function RootNavigator() {
  const { user, isLoading } = useSession();

  return (
    <>
      {!isLoading && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.paper } }}>
          <Stack.Protected guard={!!user} redirectTo="/sign-in">
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!user}>
            <Stack.Screen name="sign-in" options={{ contentStyle: { backgroundColor: palette.blue } }} />
            <Stack.Screen name="register" options={{ contentStyle: { backgroundColor: palette.blue } }} />
            <Stack.Screen name="forgot-password" options={{ contentStyle: { backgroundColor: palette.blue } }} />
          </Stack.Protected>
          {/* Google sign-in's way back; listed last so a signed-out start still lands on sign-in */}
          <Stack.Screen name="google" options={{ contentStyle: { backgroundColor: palette.blue } }} />
        </Stack>
      )}
      <Splash ready={!isLoading} target={user ? 'app' : 'auth'} />
    </>
  );
}
