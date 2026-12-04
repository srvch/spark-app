import { Component, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, themedStyles } from '../theme';
import { reportError } from '../errorReporting';

interface Props {
  children: ReactNode;
}
interface State {
  failed: boolean;
}

/** Catches a crash in any screen, reports it, and offers a way back instead of a blank screen. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    reportError(error, 'screen');
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.box}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>We have been told about it. You can try again.</Text>
        <Pressable onPress={() => this.setState({ failed: false })} accessibilityRole="button" style={styles.button}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = themedStyles(() => StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm, backgroundColor: colors.bg },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  body: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  button: { marginTop: space.md, height: 48, paddingHorizontal: 24, borderRadius: radius.lg, backgroundColor: colors.primary, justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
}));
