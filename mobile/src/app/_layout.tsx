import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PreviewProvider } from '../PreviewProvider';
import { colors } from '../theme';
export default function Layout() {
  return <SafeAreaProvider><PreviewProvider><StatusBar style="dark" />
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.ink }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="settings" options={{ title: 'riilay Settings', presentation: 'modal' }} />
      <Stack.Screen name="image" options={{ title: 'Photo', presentation: 'modal' }} />
    </Stack>
  </PreviewProvider></SafeAreaProvider>;
}
