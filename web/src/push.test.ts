import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetPushKeyCache, enablePush, prefetchPushKey, pushStatus, urlBase64ToUint8Array } from './push';

describe('urlBase64ToUint8Array', () => {
  it('decodes URL-safe base64 with missing padding', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array('_-8'))).toEqual([255, 239]);
  });
});

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

interface Setup {
  fetchFn: ReturnType<typeof vi.fn>;
  requestPermission: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  getSubscription: ReturnType<typeof vi.fn>;
}

function setup(opts: {
  key?: string;
  permission?: string;
  existing?: unknown;
  ready?: Promise<unknown> | null;
  subJson?: unknown;
} = {}): Setup {
  const fetchFn = vi.fn().mockImplementation(async (url: string) =>
    url === '/api/push/public-key' ? json({ key: opts.key ?? 'AQID' }) : json({ ok: true }));
  vi.stubGlobal('fetch', fetchFn);
  const requestPermission = vi.fn().mockResolvedValue(opts.permission ?? 'granted');
  vi.stubGlobal('Notification', { requestPermission });
  vi.stubGlobal('PushManager', class {});
  const newSub = { toJSON: () => opts.subJson ?? { endpoint: 'https://push/e', keys: { p256dh: 'P', auth: 'A' } } };
  const subscribe = vi.fn().mockResolvedValue(newSub);
  const getSubscription = vi.fn().mockResolvedValue(opts.existing ?? null);
  const reg = { pushManager: { subscribe, getSubscription } };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: opts.ready === undefined ? Promise.resolve(reg) : opts.ready ?? new Promise(() => {}) },
  });
  return { fetchFn, requestPermission, subscribe, getSubscription };
}

const subscribed = (fetchFn: ReturnType<typeof vi.fn>) => fetchFn.mock.calls.filter((c) => c[0] === '/api/push/subscribe');

describe('enablePush', () => {
  beforeEach(() => { vi.unstubAllGlobals(); __resetPushKeyCache(); });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('returns unsupported when push is unavailable in the browser', async () => {
    vi.unstubAllGlobals();
    expect(await enablePush()).toBe('unsupported');
  });

  it('returns denied and does not subscribe when permission is refused', async () => {
    const s = setup({ permission: 'denied' });
    expect(await enablePush()).toBe('denied');
    expect(s.subscribe).not.toHaveBeenCalled();
    expect(subscribed(s.fetchFn)).toHaveLength(0);
  });

  it('returns unavailable without prompting when the server has no VAPID key', async () => {
    const s = setup({ key: '' });
    expect(await enablePush()).toBe('unavailable');
    expect(s.requestPermission).not.toHaveBeenCalled();
    expect(s.subscribe).not.toHaveBeenCalled();
  });

  it('subscribes and posts the subscription on the happy path', async () => {
    const s = setup();
    expect(await enablePush()).toBe('enabled');
    const calls = subscribed(s.fetchFn);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][1].body)).toEqual({ endpoint: 'https://push/e', keys: { p256dh: 'P', auth: 'A' } });
  });

  it('replaces an existing subscription made with a different key', async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const existing = {
      options: { applicationServerKey: new Uint8Array([9, 9, 9]).buffer },
      unsubscribe,
      toJSON: () => ({}),
    };
    const s = setup({ existing });
    expect(await enablePush()).toBe('enabled');
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(s.subscribe).toHaveBeenCalledTimes(1);
  });

  it('replaces an existing subscription with no recorded key', async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const s = setup({ existing: { options: { applicationServerKey: null }, unsubscribe, toJSON: () => ({}) } });
    await enablePush();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(s.subscribe).toHaveBeenCalledTimes(1);
  });

  it('reuses an existing subscription made with the same key', async () => {
    const unsubscribe = vi.fn();
    const existing = {
      options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
      unsubscribe,
      toJSON: () => ({ endpoint: 'https://push/old', keys: { p256dh: 'P2', auth: 'A2' } }),
    };
    const s = setup({ existing });
    expect(await enablePush()).toBe('enabled');
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(s.subscribe).not.toHaveBeenCalled();
    expect(JSON.parse(subscribed(s.fetchFn)[0][1].body).endpoint).toBe('https://push/old');
  });

  it('rejects when the service worker never becomes ready', async () => {
    vi.useFakeTimers();
    setup({ ready: null });
    const p = enablePush({ readyTimeoutMs: 50 });
    const assertion = expect(p).rejects.toThrow('Service worker is not ready');
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
  });

  it('rejects when the subscription lacks keys', async () => {
    const s = setup({ subJson: { endpoint: 'https://push/e' } });
    await expect(enablePush()).rejects.toThrow();
    expect(subscribed(s.fetchFn)).toHaveLength(0);
  });

  describe('key prefetch', () => {
    const keyFetches = (fetchFn: ReturnType<typeof vi.fn>) => fetchFn.mock.calls.filter((c) => c[0] === '/api/push/public-key');

    it('asks for permission without any new network call when the key is prefetched', async () => {
      const s = setup({ key: 'abc' });
      const order: string[] = [];
      s.fetchFn.mockImplementation(async (url: string) => {
        order.push(`fetch ${url}`);
        return url === '/api/push/public-key' ? json({ key: 'abc' }) : json({ ok: true });
      });
      s.requestPermission.mockImplementation(async () => { order.push('permission'); return 'granted'; });
      expect(await prefetchPushKey()).toBe('abc');
      const before = order.length;
      await enablePush();
      expect(keyFetches(s.fetchFn)).toHaveLength(1);
      expect(order[before]).toBe('permission');
    });

    it('returns unavailable without prompting when the prefetched key is empty', async () => {
      const s = setup({ key: '' });
      await prefetchPushKey();
      expect(await enablePush()).toBe('unavailable');
      expect(s.requestPermission).not.toHaveBeenCalled();
    });

    it('fetches the key then requests permission when nothing was prefetched', async () => {
      const s = setup();
      expect(await enablePush()).toBe('enabled');
      expect(keyFetches(s.fetchFn)).toHaveLength(1);
      expect(s.requestPermission).toHaveBeenCalledTimes(1);
    });

    it('clears the cache after a failed prefetch so the next call retries', async () => {
      const s = setup();
      s.fetchFn.mockRejectedValueOnce(new Error('offline'));
      await expect(prefetchPushKey()).rejects.toThrow();
      expect(await prefetchPushKey()).toBe('AQID');
      expect(keyFetches(s.fetchFn)).toHaveLength(2);
    });

    it('shares one in-flight fetch between concurrent calls', async () => {
      const s = setup();
      await Promise.all([prefetchPushKey(), prefetchPushKey(), enablePush()]);
      expect(keyFetches(s.fetchFn)).toHaveLength(1);
    });
  });
});

describe('pushStatus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (navigator as any).serviceWorker;
    delete (window as any).PushManager;
    delete (window as any).Notification;
  });

  function env(o: { supported?: boolean; permission?: string; subscribed?: boolean } = {}) {
    if (o.supported === false) return;
    (window as any).PushManager = function () {};
    (window as any).Notification = { permission: o.permission ?? 'default' };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => (o.subscribed ? { endpoint: 'x' } : null) } }) },
    });
  }

  it('is "unsupported" where push cannot work (e.g. iPhone Safari outside the home-screen app)', async () => {
    env({ supported: false });
    expect(await pushStatus()).toBe('unsupported');
  });
  it('is "denied" when the browser has blocked notifications', async () => {
    env({ permission: 'denied' });
    expect(await pushStatus()).toBe('denied');
  });
  it('is "enabled" when this device is subscribed', async () => {
    env({ permission: 'granted', subscribed: true });
    expect(await pushStatus()).toBe('enabled');
  });
  it('is "off" when push could work but is not on yet', async () => {
    env({ permission: 'default', subscribed: false });
    expect(await pushStatus()).toBe('off');
  });
});
