import { router } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePreview } from '../PreviewProvider';
import { colors } from '../theme';

export default function Settings() {
  const { state } = usePreview();
  return <ScrollView contentContainerStyle={styles.page}>
    <Text style={styles.title}>riilay, with native controls</Text>
    <Text style={styles.body}>This first native build lets you test the chat, keyboard, photos, and files on your iPhone.</Text>
    <View style={styles.card}>
      <Text style={styles.label}>ON THIS PHONE</Text>
      <Text style={styles.detail}>{state.messages.length} test messages</Text>
      <Text style={styles.body}>Test messages and attachment copies are stored locally in this app. They are not sent to Google Drive or your other devices. Deleting the app removes its saved data.</Text>
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>THE NEXT BUILD</Text>
      <Text style={styles.body}>Google sign-in and Drive sync are the next step after this build works on your phone. They are not connected in this version.</Text>
    </View>
    <Pressable style={styles.button} accessibilityRole="button" onPress={() => { void Linking.openURL('https://dawn-feather-b084.ethan-831.workers.dev/'); }}><Text style={styles.buttonText}>Open existing riilay web app</Text></Pressable>
    <Pressable style={styles.secondary} accessibilityRole="button" onPress={() => router.back()}><Text style={styles.secondaryText}>Back to messages</Text></Pressable>
    <Text style={styles.build}>riilay · 0.1.0 · Native iPhone build</Text>
  </ScrollView>;
}
const styles = StyleSheet.create({ page: { padding: 24, gap: 18 }, title: { fontSize: 24, fontWeight: '700', color: colors.ink }, body: { fontSize: 14, lineHeight: 21, color: colors.muted }, card: { backgroundColor: 'white', borderWidth: 1, borderColor: colors.border, padding: 18, borderRadius: 12, gap: 10 }, label: { fontSize: 11, fontWeight: '700', color: colors.muted, letterSpacing: 1 }, detail: { fontSize: 17, color: colors.ink, fontWeight: '600' }, button: { borderRadius: 10, padding: 15, backgroundColor: colors.accent }, buttonText: { textAlign: 'center', color: 'white', fontWeight: '600' }, secondary: { padding: 12 }, secondaryText: { textAlign: 'center', color: colors.blue }, build: { textAlign: 'center', fontSize: 11, color: colors.muted } });
