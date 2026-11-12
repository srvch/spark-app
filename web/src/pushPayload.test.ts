import { parsePushPayload } from './pushPayload';

type Data = { json(): unknown; text(): string };
const mk = (json: () => unknown, text: () => string = () => ''): Data => ({ json, text });
const boom = () => {
  throw new Error('bad');
};

describe('parsePushPayload', () => {
  it('returns the default title for null/undefined data', () => {
    expect(parsePushPayload(null)).toEqual({ title: 'Spark' });
    expect(parsePushPayload(undefined)).toEqual({ title: 'Spark' });
  });

  it('uses title and sparkId from a valid JSON payload', () => {
    const p = { type: 'member_joined', sparkId: 's1', title: 'Someone joined your Spark' };
    expect(parsePushPayload(mk(() => p))).toEqual({ title: 'Someone joined your Spark', sparkId: 's1' });
  });

  it('falls back to Spark when title is missing, empty or not a string', () => {
    expect(parsePushPayload(mk(() => ({ sparkId: 's1' }))).title).toBe('Spark');
    expect(parsePushPayload(mk(() => ({ title: '' }))).title).toBe('Spark');
    expect(parsePushPayload(mk(() => ({ title: 5 }))).title).toBe('Spark');
  });

  it('ignores a non-string sparkId', () => {
    expect(parsePushPayload(mk(() => ({ title: 'x', sparkId: 7 }))).sparkId).toBeUndefined();
  });

  it('uses plain text when json() throws', () => {
    expect(parsePushPayload(mk(boom, () => 'Plain text'))).toEqual({ title: 'Plain text' });
  });

  it('returns the default when both json() and text() throw', () => {
    expect(parsePushPayload(mk(boom, boom))).toEqual({ title: 'Spark' });
  });

  it('caps long text at 120 characters', () => {
    expect(parsePushPayload(mk(boom, () => 'a'.repeat(500))).title).toHaveLength(120);
  });

  it('returns the default for JSON that is not an object', () => {
    expect(parsePushPayload(mk(() => 42))).toEqual({ title: 'Spark' });
    expect(parsePushPayload(mk(() => null))).toEqual({ title: 'Spark' });
  });

  it('carries the link a notification should open, only if it is a path inside the app', () => {
    const data = (o: object) => ({ json: () => o, text: () => '' });
    expect(parsePushPayload(data({ title: 'New messages', sparkId: 's1', url: '/sparks/s1?tab=chat' }))).toEqual({ title: 'New messages', sparkId: 's1', url: '/sparks/s1?tab=chat' });
    for (const bad of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', 42]) {
      expect(parsePushPayload(data({ title: 't', url: bad })).url).toBeUndefined();
    }
  });
});
