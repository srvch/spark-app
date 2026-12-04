import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, themedStyles } from '../theme';

/**
 * A themed confirmation, as a sheet that slides up from the bottom. The main action sits on top,
 * the quiet one below, both full width, so it reads the same as the rest of the app.
 */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Stay',
  destructive,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      <View style={styles.wrap}>
        <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={styles.grabber} />
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <Pressable onPress={onConfirm} accessibilityRole="button" style={({ pressed }) => [styles.btn, destructive ? styles.btnDanger : styles.btnPrimary, pressed && styles.pressed]}>
            <Text style={styles.btnPrimaryText}>{confirmLabel}</Text>
          </Pressable>
          <Pressable onPress={onCancel} accessibilityRole="button" style={({ pressed }) => [styles.btn, styles.btnQuiet, pressed && styles.pressed]}>
            <Text style={styles.btnQuietText}>{cancelLabel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(14,23,20,0.4)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.sm },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.chip, marginBottom: space.md },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  message: { fontSize: 15, color: colors.muted, lineHeight: 21, marginBottom: space.md },
  btn: { height: 54, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  btnQuiet: { backgroundColor: colors.bg },
  btnQuietText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger },
  btnPrimaryText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  pressed: { opacity: 0.85 },
}));
