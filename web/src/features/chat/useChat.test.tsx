import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChat } from './useChat';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const msg = (seq: number, userId = 'other', body = `m${seq}`) => ({ id: `id${seq}`, seq, userId, displayName: userId === 'me' ? 'Me' : 'Ann', body, createdAt: '2026-11-12T10:00:00Z' });
const ok = (messages: unknown[], extra: object = {}) => json({ open: true, closedReason: null, messages, ...extra });

let calls: Array<{ url: string; method: string; body?: string }>;
function stubApi(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body as string | undefined });
      return handler(String(url), init);
    }),
  );
}
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const setup = (opts: Partial<Parameters<typeof useChat>[1]> = {}) =>
  renderHook(() => useChat('s1', { enabled: true, active: true, meId: 'me', ...opts }));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useChat', () => {
  it('loads the latest messages once it is enabled, and reports the chat state', async () => {
    stubApi(() => ok([msg(1), msg(2)]));
    const { result } = setup();
    await flush();
    expect(calls[0].url).toContain('/api/sparks/s1/messages?limit=50');
    expect(result.current.messages.map((m) => m.body)).toEqual(['m1', 'm2']);
    expect(result.current.open).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it('does nothing for people who are not members', async () => {
    stubApi(() => ok([]));
    setup({ enabled: false });
    await tick(30_000);
    expect(calls).toHaveLength(0);
  });

  it('polls every 4 seconds with a cursor and appends only new messages', async () => {
    let n = 0;
    stubApi((url) => (url.includes('after=2') ? ok([msg(3)]) : url.includes('after=3') ? ok([]) : ok([msg(1), msg(2)])));
    const { result } = setup();
    await flush();
    await tick(4000);
    expect(calls[1].url).toContain('after=2');
    expect(result.current.messages.map((m) => m.seq)).toEqual([1, 2, 3]);
    await tick(4000);
    expect(calls[2].url).toContain('after=3');
    expect(result.current.messages).toHaveLength(3);
    void n;
  });

  it('never shows the same message twice, even if the server repeats it', async () => {
    stubApi((url) => (url.includes('after=') ? ok([msg(2)]) : ok([msg(1), msg(2)])));
    const { result } = setup();
    await flush();
    await tick(4000);
    expect(result.current.messages.map((m) => m.seq)).toEqual([1, 2]);
  });

  it('slows to every 20 seconds when the chat tab is not open', async () => {
    stubApi(() => ok([]));
    setup({ active: false });
    await flush();
    await tick(10_000);
    expect(calls).toHaveLength(1);
    await tick(10_000);
    expect(calls).toHaveLength(2);
  });

  it('pauses while the page is hidden', async () => {
    stubApi(() => ok([]));
    setup();
    await flush();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await tick(12_000);
    expect(calls).toHaveLength(1);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await tick(4000);
    expect(calls.length).toBeGreaterThan(1);
  });

  it('still does the first load when the page starts out hidden (e.g. opened in a background tab)', async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    try {
      stubApi(() => ok([msg(1)]));
      const { result } = setup();
      await flush();
      expect(result.current.messages).toHaveLength(1);
      expect(result.current.loading).toBe(false);
      await tick(12_000);
      expect(calls).toHaveLength(1); // and then it waits
    } finally {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    }
  });

  it('catches up straight away when the page becomes visible again', async () => {
    stubApi(() => ok([]));
    setup();
    await flush();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await tick(8000);
    const before = calls.length;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();
    expect(calls.length).toBe(before + 1);
  });

  it('stops asking once the server says you are not a member', async () => {
    stubApi(() => json({ code: 'not_member', message: 'Only people in this Spark can use its chat' }, 403));
    const { result } = setup();
    await flush();
    await tick(40_000);
    expect(calls).toHaveLength(1);
    expect(result.current.forbidden).toBe(true);
  });

  it('copes with a server that returns something unexpected', async () => {
    stubApi(() => json({ id: 's1', title: 'not a chat response' }));
    const { result } = setup();
    await flush();
    expect(result.current.messages).toEqual([]);
  });

  describe('unread', () => {
    it('counts other people\'s messages newer than what was last read, while the chat is not open', async () => {
      localStorage.setItem('spark-chat-read:s1', '2');
      stubApi(() => ok([msg(1), msg(2), msg(3, 'other'), msg(4, 'me'), msg(5, 'other')]));
      const { result } = setup({ active: false });
      await flush();
      expect(result.current.unread).toBe(2); // 3 and 5; 4 is mine
    });

    it('is zero while the chat is open, and remembers how far you have read', async () => {
      stubApi(() => ok([msg(1), msg(2)]));
      const { result } = setup({ active: true });
      await flush();
      expect(result.current.unread).toBe(0);
      expect(localStorage.getItem('spark-chat-read:s1')).toBe('2');
    });
  });

  describe('sending', () => {
    it('shows the message at once, then swaps in the saved one', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      stubApi(async (url, init) => {
        if (init?.method === 'POST') {
          await gate;
          return json(msg(9, 'me', 'hello there'), 201);
        }
        return ok([msg(1)]);
      });
      const { result } = setup();
      await flush();
      let sent!: Promise<void>;
      act(() => {
        sent = result.current.send('hello there');
      });
      expect(result.current.messages.at(-1)).toMatchObject({ body: 'hello there', status: 'sending', userId: 'me' });
      release();
      await act(async () => sent);
      expect(result.current.messages.map((m) => [m.body, m.status])).toEqual([['m1', undefined], ['hello there', undefined]]);
      expect(JSON.parse(calls.find((c) => c.method === 'POST')!.body!)).toEqual({ body: 'hello there' });
    });

    it('marks a failed send, keeps the text, and can retry it', async () => {
      let fail = true;
      stubApi((url, init) => (init?.method === 'POST' ? (fail ? json({ code: 'internal', message: 'Boom' }, 500) : json(msg(2, 'me', 'try me'), 201)) : ok([])));
      const { result } = setup();
      await flush();
      await act(async () => result.current.send('try me'));
      const failed = result.current.messages.at(-1)!;
      expect(failed).toMatchObject({ body: 'try me', status: 'failed' });
      fail = false;
      await act(async () => result.current.retry(failed.localId!));
      expect(result.current.messages.map((m) => [m.body, m.status])).toEqual([['try me', undefined]]);
    });

    it('does not duplicate a sent message when the next poll returns it', async () => {
      stubApi((url, init) => (init?.method === 'POST' ? json(msg(2, 'me', 'hi'), 201) : url.includes('after=') ? ok([msg(2, 'me', 'hi')]) : ok([msg(1)])));
      const { result } = setup();
      await flush();
      await act(async () => result.current.send('hi'));
      await tick(4000);
      expect(result.current.messages.map((m) => m.body)).toEqual(['m1', 'hi']);
    });

    it('rejects blank text without calling the server', async () => {
      stubApi(() => ok([]));
      const { result } = setup();
      await flush();
      await act(async () => result.current.send('   '));
      expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    });

    it('closes the chat when the server says it has closed', async () => {
      stubApi((url, init) => (init?.method === 'POST' ? json({ code: 'chat_closed', message: 'Chat has closed' }, 409) : ok([])));
      const { result } = setup();
      await flush();
      await act(async () => result.current.send('late'));
      expect(result.current.open).toBe(false);
    });
  });
});
