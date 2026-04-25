import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { usePushNotifications } from '../hooks/usePushNotifications';
import NotificationBanner from '../components/NotificationBanner';

export default function RootLayout() {
  usePushNotifications(); // register for global notifications on app start
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <NotificationBanner />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="match/[id]" options={{ headerShown: true, title: 'Live Match', headerStyle: { backgroundColor: '#0f172a' }, headerTintColor: '#fff' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
