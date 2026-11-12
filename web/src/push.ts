import { api } from './api';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export type PushStatus = 'unsupported' | 'denied' | 'enabled' | 'off';

/** Where this device stands: can it get push, is it blocked, is it already subscribed. */
export async function pushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await whenReady(3000);
    const sub = await reg.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'enabled' : 'off';
  } catch {
    return 'off';
  }
}

export function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const bytes = new Uint8Array(a);
  return bytes.every((v, i) => v === b[i]);
}

function whenReady(timeoutMs: number): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Service worker is not ready')), timeoutMs);
  });
  return Promise.race([navigator.serviceWorker.ready, timeout]).finally(() => clearTimeout(timer));
}

let keyPromise: Promise<string> | null = null;

function getPushKey(): Promise<string> {
  if (!keyPromise) {
    const p = api<{ key: string }>('/push/public-key').then((r) => r.key);
    keyPromise = p;
    p.catch(() => { if (keyPromise === p) keyPromise = null; });
  }
  return keyPromise;
}

// Call on mount so the key is already resolved when the user taps "Enable": iOS only honours
// the permission prompt shortly after the tap, so no network wait may precede it.
export function prefetchPushKey(): Promise<string> {
  return getPushKey();
}

export function __resetPushKeyCache(): void {
  keyPromise = null;
}

// Order: check support, get the (usually prefetched) VAPID key, and only then ask for
// permission, so the user is never prompted when push cannot work.
export async function enablePush(
  opts: { readyTimeoutMs?: number } = {},
): Promise<'enabled' | 'denied' | 'unsupported' | 'unavailable'> {
  if (!pushSupported()) return 'unsupported';
  const key = await getPushKey();
  if (!key) return 'unavailable';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const reg = await whenReady(opts.readyTimeoutMs ?? 10000);
  const appKey = urlBase64ToUint8Array(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, appKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Invalid push subscription');
  await api('/push/subscribe', { body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } });
  return 'enabled';
}
