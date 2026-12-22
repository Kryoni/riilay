import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePreview } from '../PreviewProvider';
import { attachmentUri } from '../files';
import { colors } from '../theme';
export default function Photo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = usePreview();
  const file = state.messages.flatMap(message => message.attachments).find(item => item.id === id);
  if (!file) return <View style={styles.page}><Text>That photo is no longer available.</Text></View>;
  const share = async () => {
    try { if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is not available.'); await Sharing.shareAsync(attachmentUri(file), { mimeType: file.mimeType }); }
    catch (reason) { Alert.alert('riilay', reason instanceof Error ? reason.message : 'Could not share this photo.'); }
  };
  return <View style={styles.page}><Image source={{ uri: attachmentUri(file) }} style={styles.image} resizeMode="contain" /><Text style={styles.name}>{file.name}</Text><Pressable accessibilityRole="button" style={styles.button} onPress={() => { void share(); }}><Text style={styles.buttonText}>Share or save photo</Text></Pressable></View>;
}
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 16 }, image: { flex: 1, width: '100%' }, name: { textAlign: 'center', color: colors.muted, fontSize: 12 }, button: { borderRadius: 10, backgroundColor: colors.accent, padding: 16, marginBottom: 24 }, buttonText: { color: 'white', fontWeight: '600', textAlign: 'center' } });
