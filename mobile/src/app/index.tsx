import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreview } from '../PreviewProvider';
import { IconButton } from '../components/IconButton';
import { attachmentUri, keepAttachment, removeAttachment } from '../files';
import { MAX_FILES, MAX_TEXT, formatBytes, matches, type LocalAttachment, type LocalMessage } from '../model';
import { colors } from '../theme';

export default function Chat() {
  const { state, update, ready, error, retrySave, deviceId } = usePreview();
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [away, setAway] = useState(false);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [inputHeight, setInputHeight] = useState(38);
  const list = useRef<FlatList<LocalMessage>>(null);
  const input = useRef<TextInput>(null);
  const following = useRef(true);
  const sending = useRef(false);
  const jumpFrame = useRef<number | null>(null);
  const filtered = useMemo(() => state.messages.filter(message => matches(message, query)), [state.messages, query]);
  const bytes = state.messages.reduce((sum, message) => sum + message.attachments.reduce((total, file) => total + file.size, 0), 0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); if (jumpFrame.current !== null) cancelAnimationFrame(jumpFrame.current); };
  }, []);
  const report = (reason: unknown) => Alert.alert('riilay', reason instanceof Error ? reason.message : 'That action could not be completed.');
  const scrollLatest = () => list.current?.scrollToEnd({ animated: false });
  const jump = () => {
    following.current = true;
    setAway(false);
    setScrollEnabled(false);
    if (jumpFrame.current !== null) cancelAnimationFrame(jumpFrame.current);
    jumpFrame.current = requestAnimationFrame(() => {
      scrollLatest();
      jumpFrame.current = requestAnimationFrame(() => { setScrollEnabled(true); scrollLatest(); jumpFrame.current = null; });
    });
  };
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const distance = Math.max(0, nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y);
    following.current = distance < 80;
    setAway(distance > 16);
  };
  const saveDraft = (text: string) => { void update(current => ({ ...current, draft: text })).catch(() => {}); };
  const send = async () => {
    if (!ready || sending.current || picking || (!state.draft.trim() && !state.staged.length)) return;
    sending.current = true;
    setBusy(true);
    const message: LocalMessage = { version: 1, id: randomUUID(), text: state.draft, createdAt: new Date().toISOString(), sender: { deviceId, name: 'My iPhone', platform: 'iphone' }, target: 'all', attachments: state.staged };
    following.current = true;
    setAway(false);
    setInputHeight(38);
    try { await update(current => ({ ...current, messages: [...current.messages, message], draft: '', staged: [] })); }
    catch { /* The message stays visible in memory and the persistence banner offers Retry. */ }
    finally { sending.current = false; setBusy(false); }
  };
  const addFiles = async (sources: Parameters<typeof keepAttachment>[0][]) => {
    if (state.staged.length + sources.length > MAX_FILES) throw new Error('Attach up to 20 files at a time.');
    const copied: LocalAttachment[] = [];
    try {
      for (const source of sources) copied.push(await keepAttachment(source));
    } catch (reason) {
      for (const file of copied) removeAttachment(file);
      throw reason;
    }
    // A save failure leaves copied files and the visible draft intact for Retry.
    await update(current => ({ ...current, staged: [...current.staged, ...copied] }));
  };
  const pick = async (photos: boolean) => {
    if (picking || !ready || busy) return;
    setPicking(true);
    try {
      if (state.staged.length >= MAX_FILES) throw new Error('Attach up to 20 files at a time.');
      if (photos) {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_FILES - state.staged.length, quality: 1 });
        if (!result.canceled) await addFiles(result.assets.map(asset => ({ uri: asset.uri, name: asset.fileName || 'photo.jpg', size: asset.fileSize, mimeType: asset.mimeType || 'image/jpeg', width: asset.width, height: asset.height })));
      } else {
        const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
        if (!result.canceled) await addFiles(result.assets.map(asset => ({ uri: asset.uri, name: asset.name, size: asset.size, mimeType: asset.mimeType })));
      }
    } catch (reason) { report(reason); }
    finally { setPicking(false); }
  };
  const openPicker = () => {
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options: ['Cancel', 'Photo Library', 'Choose Files'], cancelButtonIndex: 0 }, index => { if (index) void pick(index === 1); });
    else Alert.alert('Attach', 'Choose an attachment', [{ text: 'Photos', onPress: () => void pick(true) }, { text: 'Files', onPress: () => void pick(false) }, { text: 'Cancel', style: 'cancel' }]);
  };
  const shareFile = async (file: LocalAttachment) => {
    try {
      if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(attachmentUri(file), { mimeType: file.mimeType, dialogTitle: file.name });
    } catch (reason) { report(reason); }
  };
  const messageMenu = (message: LocalMessage) => {
    if (!message.text) return;
    Alert.alert('Message', undefined, [{ text: 'Copy text', onPress: () => { void Clipboard.setStringAsync(message.text).catch(report); } }, { text: 'Cancel', style: 'cancel' }]);
  };
  const fileMenu = (file: LocalAttachment) => Alert.alert(file.name, formatBytes(file.size), [
    { text: 'Share or Save to Files', onPress: () => void shareFile(file) },
    { text: 'Copy filename', onPress: () => { void Clipboard.setStringAsync(file.name).catch(report); } },
    { text: 'Cancel', style: 'cancel' },
  ]);
  const removeStaged = (file: LocalAttachment) => {
    void update(current => ({ ...current, staged: current.staged.filter(item => item.id !== file.id) })).then(() => removeAttachment(file)).catch(report);
  };
  const renderAttachment = (file: LocalAttachment) => {
    if (file.mimeType.startsWith('image/')) {
      const ratio = file.width && file.height ? file.width / file.height : 1;
      const imageWidth = Math.min(Math.max(60, width - 86), 300, 340 * ratio);
      const imageHeight = Math.min(340, imageWidth / ratio);
      return <View key={file.id} style={styles.imageWrapper}>
        <Pressable accessibilityRole="button" accessibilityLabel={`View ${file.name}`} onLongPress={() => fileMenu(file)} onPress={() => router.push({ pathname: '/image', params: { id: file.id } })}>
          <Image source={{ uri: attachmentUri(file) }} style={{ width: imageWidth, height: imageHeight, borderRadius: 10 }} resizeMode="contain" onLoad={() => { if (following.current) scrollLatest(); }} />
        </Pressable>
        <IconButton name="ellipsis-horizontal" label={`Actions for ${file.name}`} onPress={() => fileMenu(file)} style={styles.photoActions} />
      </View>;
    }
    return <Pressable key={file.id} accessibilityRole="button" accessibilityLabel={`Share or save ${file.name}`} style={styles.fileCard} onPress={() => void shareFile(file)} onLongPress={() => fileMenu(file)}>
      <View style={styles.fileIcon}><Ionicons name="document-text-outline" color="#8989b5" size={29} /></View>
      <View style={styles.fileDetails}><Text style={styles.fileName}>{file.name}</Text><Text style={styles.fileSize}>{formatBytes(file.size)}</Text></View>
      <IconButton name="ellipsis-horizontal" label={`Actions for ${file.name}`} onPress={() => fileMenu(file)} />
    </Pressable>;
  };
  const renderMessage = ({ item, index }: { item: LocalMessage; index: number }) => {
    const date = new Date(item.createdAt);
    const dayChanged = index === 0 || date.toDateString() !== new Date(filtered[index - 1].createdAt).toDateString();
    return <View>
      {dayChanged && <View style={styles.dateSeparator}><View style={styles.rule} /><Text style={styles.dateText}>{date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</Text><View style={styles.rule} /></View>}
      <View style={styles.message}>
        <View style={styles.avatar}><Ionicons name="phone-portrait-outline" size={21} color={colors.green} /></View>
        <View style={styles.messageBody}>
          <View style={styles.authorLine}><Text style={styles.author}>You</Text><Text style={styles.time}>{date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text><View style={styles.spacer} />{item.text ? <IconButton name="ellipsis-horizontal" label="Message actions" onPress={() => messageMenu(item)} style={styles.messageActions} /> : null}</View>
          {item.text ? <Pressable onLongPress={() => messageMenu(item)}><Text selectable style={styles.messageText}>{item.text}</Text></Pressable> : null}
          {item.attachments.map(renderAttachment)}
        </View>
      </View>
    </View>;
  };
  return <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <View style={styles.logo}><Ionicons name="swap-horizontal" size={25} color="white" /></View>
        <View style={styles.heading}><Text style={styles.title}>My devices</Text><Text style={styles.subtitle}>Native build · this phone only</Text></View>
        {away && <IconButton name="arrow-down" label="Jump to latest messages" onPress={jump} />}
        <IconButton name={searching ? 'close-outline' : 'search-outline'} label={searching ? 'Close search' : 'Search messages'} onPress={() => { setSearching(!searching); setQuery(''); following.current = true; }} />
        <IconButton name="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>
      <View style={styles.storage}><Ionicons name="phone-portrait-outline" size={15} color={colors.muted} /><Text style={styles.storageText}>On this phone · {(bytes / 1e9).toFixed(3)} GB of attachments</Text></View>
      {searching && <View style={styles.searchRow}><TextInput accessibilityLabel="Search messages" autoFocus value={query} onChangeText={setQuery} placeholder="Search messages or filenames" placeholderTextColor={colors.muted} style={styles.searchInput} returnKeyType="search" /><Text style={styles.results}>{filtered.length}</Text></View>}
      {error && <View style={styles.error}><Text style={styles.errorText}>{error}</Text>{ready && <Pressable accessibilityRole="button" onPress={() => { void retrySave().catch(() => {}); }}><Text style={styles.retry}>Retry</Text></Pressable>}</View>}
      {!ready && !error ? <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.subtitle}>Opening riilay…</Text></View> : <FlatList
        ref={list} data={filtered} renderItem={renderMessage} keyExtractor={item => item.id} style={styles.feed}
        contentContainerStyle={styles.feedContent} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        scrollEnabled={scrollEnabled} onScroll={onScroll} scrollEventThrottle={16}
        onContentSizeChange={() => { if (following.current) scrollLatest(); }} onLayout={() => { if (following.current) scrollLatest(); }}
        ListEmptyComponent={<View style={styles.welcome}>
          <View style={styles.welcomeLogo}><Ionicons name="swap-horizontal" size={35} color={colors.accent} /></View>
          <Text style={styles.welcomeTitle}>{query ? 'No matches' : 'riilay on your iPhone'}</Text>
          <Text style={styles.welcomeText}>{query ? 'Try another message or filename.' : 'Try the keyboard, send a note, or attach a photo. These test messages stay on this phone; Google Drive sync is the next step.'}</Text>
          {!query && <Pressable style={styles.startButton} accessibilityRole="button" onPress={() => input.current?.focus()}><Text style={styles.startText}>Write a message</Text></Pressable>}
        </View>} />}
      <View style={[styles.footer, { paddingBottom: keyboardOpen ? 8 : Math.max(10, bottom) }]}>
        {state.staged.length > 0 && <ScrollView style={styles.staged} contentContainerStyle={styles.stagedContent} keyboardShouldPersistTaps="handled">{state.staged.map(file => <View key={file.id} style={styles.stagedFile}><Text numberOfLines={1} style={styles.stagedName}>{file.name}</Text><IconButton name="close-outline" label={`Remove ${file.name}`} disabled={busy || picking} onPress={() => removeStaged(file)} /></View>)}</ScrollView>}
        <View style={styles.composer}>
          <IconButton name="add-outline" label="Attach a photo or file" disabled={!ready || picking || busy} onPress={openPicker} />
          <TextInput ref={input} accessibilityLabel="Message your devices" placeholder="Message your devices…" placeholderTextColor={colors.muted}
            value={state.draft} onChangeText={saveDraft} maxLength={MAX_TEXT} editable={ready} multiline
            keyboardType="default" keyboardAppearance="light" returnKeyType="send" submitBehavior="submit" autoCapitalize="sentences" autoCorrect spellCheck
            onSubmitEditing={() => { void send(); }} onContentSizeChange={event => setInputHeight(Math.min(112, Math.max(38, event.nativeEvent.contentSize.height)))}
            style={[styles.input, { height: inputHeight }]} />
          {busy || picking ? <ActivityIndicator style={styles.progress} color={colors.accent} /> : <IconButton name="paper-plane-outline" label="Send message" disabled={!ready || (!state.draft.trim() && !state.staged.length)} onPress={() => { void send(); }} />}
        </View>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, minHeight: 62, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  logo: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  heading: { flex: 1, minWidth: 0 }, title: { fontSize: 17, fontWeight: '700', color: colors.ink }, subtitle: { fontSize: 11, color: colors.muted, marginTop: 4 },
  storage: { paddingHorizontal: 16, paddingVertical: 9, gap: 7, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  storageText: { color: colors.muted, fontSize: 12 }, searchRow: { padding: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }, searchInput: { flex: 1, backgroundColor: colors.composer, borderRadius: 8, padding: 10, color: colors.ink, fontSize: 16 }, results: { color: colors.muted, fontSize: 12 },
  error: { padding: 12, gap: 12, flexDirection: 'row', backgroundColor: '#fff0e8' }, errorText: { flex: 1, color: '#9a4425', fontSize: 12 }, retry: { color: colors.blue, fontWeight: '600' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, feed: { flex: 1 }, feedContent: { flexGrow: 1, paddingTop: 14, paddingBottom: 12 },
  welcome: { flex: 1, paddingHorizontal: 32, paddingVertical: 50, justifyContent: 'center', alignItems: 'center' }, welcomeLogo: { backgroundColor: '#e8e9ff', padding: 17, borderRadius: 24 }, welcomeTitle: { marginTop: 20, fontWeight: '700', fontSize: 22, color: colors.ink, textAlign: 'center' }, welcomeText: { marginTop: 10, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center' }, startButton: { marginTop: 20, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: colors.accent, borderRadius: 10 }, startText: { color: 'white', fontWeight: '600' },
  dateSeparator: { flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 14, marginVertical: 16 }, rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, dateText: { fontSize: 10, fontWeight: '600', color: colors.muted },
  message: { flexDirection: 'row', paddingHorizontal: 13, marginBottom: 19, gap: 11 }, avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.avatar },
  messageBody: { flex: 1, minWidth: 0 }, authorLine: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 25 }, author: { fontSize: 14, fontWeight: '700', color: colors.ink }, time: { fontSize: 11, color: colors.muted }, spacer: { flex: 1 }, messageActions: { height: 25, width: 34 }, messageText: { fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: 2 },
  imageWrapper: { marginTop: 6, alignSelf: 'flex-start', position: 'relative' }, photoActions: { position: 'absolute', top: 5, right: 5, backgroundColor: '#fafafae8', borderRadius: 9, width: 36, height: 32 },
  fileCard: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: 'white', flexDirection: 'row', alignItems: 'center', padding: 10, gap: 9, marginTop: 6 }, fileIcon: { width: 43, height: 48, backgroundColor: '#eeeef8', borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, fileDetails: { flex: 1, minWidth: 0 }, fileName: { fontSize: 14, color: colors.blue, lineHeight: 19 }, fileSize: { fontSize: 11, color: colors.muted, marginTop: 4 },
  footer: { paddingTop: 7, paddingHorizontal: 12, backgroundColor: colors.background }, composer: { flexDirection: 'row', alignItems: 'center', padding: 4, borderRadius: 25, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.composer }, input: { flex: 1, fontSize: 16, lineHeight: 21, color: colors.ink, paddingTop: 9, paddingBottom: 8, paddingHorizontal: 5, textAlignVertical: 'center' }, progress: { width: 44, height: 44 },
  staged: { maxHeight: 140, marginBottom: 8 }, stagedContent: { gap: 5 }, stagedFile: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ececf8', borderRadius: 8, paddingLeft: 12 }, stagedName: { flex: 1, fontSize: 12, color: colors.ink },
});
