import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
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
