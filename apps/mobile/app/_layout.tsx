import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { t } from '../src/i18n';
import { playerEngine } from '../src/player';
import { useTheme } from '../src/ui/tokens';

export default function RootLayout() {
  const theme = useTheme();

  useEffect(() => {
    playerEngine.configure().catch((error) => {
      console.warn('[audio] failed to configure audio session', error);
    });
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.bg },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="player"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="spike"
            options={{
              headerShown: true,
              title: t('spike.title'),
              headerStyle: { backgroundColor: theme.colors.bg },
              headerTintColor: theme.colors.text,
              headerShadowVisible: false,
            }}
          />
        </Stack>
        <StatusBar style="auto" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
