import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { ageBand, ageOn, assertDateOfBirth } from '../src/lib/profile';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const patch = (cookie: string, payload: object) => t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie }, payload });
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });
const soon = () => new Date(Date.now() + 3 * 3_600_000);
const yearsAgo = (n: number) => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - n);
  return d.toISOString().slice(0, 10);
};

describe('Age and birthday', () => {
  it('works out age on the birthday, not a day early', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    expect(ageOn('2008-06-15', now)).toBe(18);
    expect(ageOn('2008-06-16', now)).toBe(17);
  });

  it('shows only a band to other people, and nothing for under 18', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    expect(ageBand('1995-01-01', now)).toBe('25–34');
    expect(ageBand('1970-01-01', now)).toBe('45+');
    expect(ageBand('2002-01-01', now)).toBe('18–24');
    expect(ageBand('2015-01-01', now)).toBeNull();
  });

  it('refuses a birthday that is not real, or that makes someone under 18', () => {
    expect(() => assertDateOfBirth('2026-02-30')).toThrow();
    expect(() => assertDateOfBirth(yearsAgo(16))).toThrow(/18 or older/);
    expect(() => assertDateOfBirth(yearsAgo(20))).not.toThrow();
  });
});

describe('Profile setup', () => {
  it('saves a birthday, gender and terms, and marks the profile complete once a photo is there', async () => {
    const user = await t.login('+919800000121', 'Asha');
    await t.deps.db.query('UPDATE users SET date_of_birth = NULL, terms_accepted_at = NULL, avatar = NULL WHERE id = $1', [user.userId]);
    const res = await patch(user.cookie, { dateOfBirth: yearsAgo(25), gender: 'woman', acceptTerms: true, onboarded: true });
    expect(res.statusCode).toBe(200);
    const me = (await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: user.cookie } })).json();
    expect(me).toMatchObject({ gender: 'woman', termsAccepted: true, profileComplete: false });
    await t.deps.db.query("UPDATE users SET avatar = 'data:image/png;base64,AAAA' WHERE id = $1", [user.userId]);
    expect((await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: user.cookie } })).json().profileComplete).toBe(true);
  });

  it('rejects an under-18 birthday on save', async () => {
    const user = await t.login('+919800000122', 'Teen');
    const res = await patch(user.cookie, { dateOfBirth: yearsAgo(15) });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('too_young');
  });

  it('blocks joining without terms, and without a photo, and says what is missing', async () => {
    const host = await t.login('+919800000123', 'Host');
    const member = await t.login('+919800000124', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon() });

    await t.deps.db.query('UPDATE users SET terms_accepted_at = NULL WHERE id = $1', [member.userId]);
    expect((await join(member.cookie, id)).json().code).toBe('terms_required');

    await t.deps.db.query('UPDATE users SET terms_accepted_at = now(), avatar = NULL WHERE id = $1', [member.userId]);
    expect((await join(member.cookie, id)).json().code).toBe('photo_required');

    await t.deps.db.query("UPDATE users SET avatar = 'data:image/png;base64,AAAA' WHERE id = $1", [member.userId]);
    expect((await join(member.cookie, id)).statusCode).toBe(200);
  });

  it('shows other people only the age band, never the birthday', async () => {
    const viewer = await t.login('+919800000125', 'Viewer');
    const other = await t.login('+919800000126', 'Other');
    await t.deps.db.query("UPDATE users SET date_of_birth = '1990-03-04' WHERE id = $1", [other.userId]);
    const profile = (await t.app.inject({ method: 'GET', url: `/api/users/${other.userId}`, headers: { cookie: viewer.cookie } })).json();
    expect(profile.ageBand).toBe('35–44');
    expect(JSON.stringify(profile)).not.toContain('1990-03-04');
    expect(profile).not.toHaveProperty('dob');
  });
});
