import { brandBlue, palette } from '@/constants/theme'; // first: text size and screen colours apply to every style built after it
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
    // the design kit's faces, shipped in assets/fonts (SIL Open Font License)
    Gabarito_500Medium: require('../../assets/fonts/Gabarito_500Medium.ttf'),
    Gabarito_600SemiBold: require('../../assets/fonts/Gabarito_600SemiBold.ttf'),
    Gabarito_700Bold: require('../../assets/fonts/Gabarito_700Bold.ttf'),
    Gabarito_800ExtraBold: require('../../assets/fonts/Gabarito_800ExtraBold.ttf'),
    OpenSans_400Regular: require('../../assets/fonts/OpenSans_400Regular.ttf'),
    OpenSans_500Medium: require('../../assets/fonts/OpenSans_500Medium.ttf'),
    OpenSans_600SemiBold: require('../../assets/fonts/OpenSans_600SemiBold.ttf'),
    OpenSans_700Bold: require('../../assets/fonts/OpenSans_700Bold.ttf'),
  });
  const fontsReady = fontsLoaded || !!fontError;

  // the system splash is plain Eschool blue, like the opening animation, so hiding it shows no change
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  return (
    <SessionProvider>
      <IntroProvider>
        <View style={{ flex: 1, backgroundColor: brandBlue }}>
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
            <Stack.Screen name="sign-in" options={{ contentStyle: { backgroundColor: brandBlue } }} />
            <Stack.Screen name="register" options={{ contentStyle: { backgroundColor: brandBlue } }} />
            <Stack.Screen name="forgot-password" options={{ contentStyle: { backgroundColor: brandBlue } }} />
          </Stack.Protected>
          {/* Google sign-in's way back; listed last so a signed-out start still lands on sign-in */}
          <Stack.Screen name="google" options={{ contentStyle: { backgroundColor: brandBlue } }} />
        </Stack>
      )}
      <Splash ready={!isLoading} target={user ? 'app' : 'auth'} />
    </>
  );
}
