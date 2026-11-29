import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

/** A themed confirmation sheet. Used instead of the system alert so confirmations match the app. */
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
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.wrap}>
        <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.row}>
            <Pressable onPress={onCancel} accessibilityRole="button" style={({ pressed }) => [styles.btn, styles.btnQuiet, pressed && styles.pressed]}>
              <Text style={styles.btnQuietText}>{cancelLabel}</Text>
            </Pressable>
            <Pressable onPress={onConfirm} accessibilityRole="button" style={({ pressed }) => [styles.btn, destructive ? styles.btnDanger : styles.btnPrimary, pressed && styles.pressed]}>
              <Text style={styles.btnPrimaryText}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: space.xl },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(14,23,20,0.35)' },
  card: { backgroundColor: colors.surface, borderRadius: 26, padding: space.xl, gap: space.sm },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  message: { fontSize: 15, color: colors.muted, lineHeight: 21, marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.sm },
  btn: { flex: 1, height: 50, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  btnQuiet: { backgroundColor: colors.chip },
  btnQuietText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger },
  btnPrimaryText: { fontSize: 16, fontWeight: '700', color: colors.onPrimary },
  pressed: { opacity: 0.85 },
});
