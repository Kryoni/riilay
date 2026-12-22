import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme';
export function IconButton({ name, label, onPress, disabled = false, style }: { name: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, style, { opacity: disabled ? 0.3 : pressed ? 0.55 : 1 }]}>
    <Ionicons name={name} size={25} color={colors.muted} />
  </Pressable>;
}
const styles = StyleSheet.create({ button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } });
