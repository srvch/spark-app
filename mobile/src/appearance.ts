import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/** Follow the phone, or always light, or always dark. */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_LABEL: Record<ThemeChoice, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const KEY = 'spark.theme';
const CHOICES: ThemeChoice[] = ['system', 'light', 'dark'];

// The choice as last set. Read on launch (see index.tsx), and updated when the user picks one.
let choice: ThemeChoice = 'system';

export function getThemeChoice(): ThemeChoice {
  return choice;
}

/** Loads the saved choice. Call this before any screen module is loaded. */
export async function loadThemeChoice(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved && (CHOICES as string[]).includes(saved)) choice = saved as ThemeChoice;
  } catch {
    // Storage unavailable: keep following the phone.
  }
  // Also apply it to system UI such as alerts and the status bar.
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

/** Remembers the choice, so the next launch uses it too. */
export async function saveThemeChoice(next: ThemeChoice): Promise<void> {
  choice = next;
  Appearance.setColorScheme(next === 'system' ? 'unspecified' : next);
  try {
    await AsyncStorage.setItem(KEY, next);
  } catch {
    // Not saved: the choice still applies until the app closes.
  }
}
