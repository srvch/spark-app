// Push notifications are off for now: the app doesn't include expo-notifications.
// The original version is kept at scratchpad/pushRegistration.original.ts for when push comes back.

/**
 * Push is off, so this asks for no permission and sends no token. Always reports 'unavailable'.
 */
export async function registerForPush(): Promise<'registered' | 'denied' | 'unavailable'> {
  return 'unavailable';
}

/** Nothing to undo while push is off. */
export async function unregisterPush(): Promise<void> {}
