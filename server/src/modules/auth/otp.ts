import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';

const PHONE_RE = /^\+91[6-9]\d{9}$/;
const OTP_TTL_S = 300;
const MAX_ATTEMPTS = 3;
const PHONE_LIMIT = 5;
const IP_LIMIT = 20;
const WINDOW_S = 3600;

const hash = (code: string) => createHash('sha256').update(code).digest();

export function assertValidPhone(phone: string): void {
  if (!PHONE_RE.test(phone)) throw new AppError(400, 'invalid_phone', 'Enter a valid Indian mobile number');
}

/** Atomically INCR and ensure a TTL (EXPIRE NX also repairs keys that lost theirs). */
async function incrWithTtl(deps: Deps, key: string, ttlS: number): Promise<number> {
  const res = await deps.redis.multi().incr(key).expire(key, ttlS, 'NX').exec();
  if (!res) throw new Error('redis transaction aborted');
  for (const [err] of res) if (err) throw err;
  return res[0][1] as number;
}

async function hit(deps: Deps, key: string, limit: number): Promise<void> {
  const n = await incrWithTtl(deps, key, WINDOW_S);
  if (n > limit) throw new AppError(429, 'rate_limited', 'Too many requests. Try again later.');
}

export async function requestOtp(deps: Deps, phone: string, ip: string): Promise<void> {
  assertValidPhone(phone);
  await hit(deps, `otp:rl:phone:${phone}`, PHONE_LIMIT);
  await hit(deps, `otp:rl:ip:${ip}`, IP_LIMIT);

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await deps.redis.set(`otp:code:${phone}`, hash(code).toString('hex'), 'EX', OTP_TTL_S);
  await deps.redis.del(`otp:attempts:${phone}`);
  try {
    await deps.sms.send(phone, code);
  } catch {
    throw new AppError(502, 'sms_failed', 'Could not send the code. Please retry shortly.');
  }
}

/** Validates the code and counts the attempt, but leaves a correct code valid. */
export async function checkOtp(deps: Deps, phone: string, code: string): Promise<void> {
  assertValidPhone(phone);
  const invalid = new AppError(400, 'otp_invalid', 'That code is not valid');
  const stored = await deps.redis.get(`otp:code:${phone}`);
  if (!stored) throw invalid;

  const attempts = await incrWithTtl(deps, `otp:attempts:${phone}`, OTP_TTL_S);
  if (attempts > MAX_ATTEMPTS) {
    await deps.redis.del(`otp:code:${phone}`);
    throw invalid;
  }

  const ok =
    /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(stored, 'hex'), hash(code));
  if (!ok) throw invalid;
}

/** Atomic single-use consumption of the code. */
export async function consumeOtp(deps: Deps, phone: string): Promise<void> {
  const n = await deps.redis.del(`otp:code:${phone}`);
  await deps.redis.del(`otp:attempts:${phone}`);
  if (n === 0) throw new AppError(400, 'otp_invalid', 'That code is not valid');
}

export async function verifyOtp(deps: Deps, phone: string, code: string): Promise<void> {
  await checkOtp(deps, phone, code);
  await consumeOtp(deps, phone);
}
