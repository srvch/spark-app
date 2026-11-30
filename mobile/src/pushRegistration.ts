import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api';

// Show a banner and play the sound when a push arrives while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let registeredToken: string | null = null;

/**
 * Asks for permission and sends this phone's push token to the Spark server, so Sparks can reach you when the app is closed.
 * Does nothing on a simulator, or when permission is refused. Never throws.
 */
export async function registerForPush(): Promise<'registered' | 'denied' | 'unavailable'> {
  try {
    if (!Device.isDevice) return 'unavailable';
    const current = await Notifications.getPermissionsAsync();
    const status = current.status === 'granted' ? current.status : (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return 'unavailable';
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api('/push/device', { method: 'POST', body: { token } });
    registeredToken = token;
    return 'registered';
  } catch {
    return 'unavailable';
  }
}

/** Stops this phone getting pushes once someone has signed out. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try {
    await api('/push/device', { method: 'DELETE', body: { token } });
  } catch {
    // If the server can't be reached, the token is removed the next time Expo reports it as gone.
  }
}
