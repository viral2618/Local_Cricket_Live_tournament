import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { usePushNotifications } from '../hooks/usePushNotifications';

export default function RootLayout() {
  usePushNotifications(); // native foreground, background, and terminated push handling
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="match/[id]" options={{ headerShown: true, title: 'Live Match', headerStyle: { backgroundColor: '#1f1b18' }, headerTintColor: '#fff' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
