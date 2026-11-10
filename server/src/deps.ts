import type { Redis } from 'ioredis';
import type { Db } from './db';
import type { SmsSender } from './lib/sms';
import type { PushSender } from './lib/push';

export interface Deps {
  db: Db;
  redis: Redis;
  sms: SmsSender;
  push: PushSender;
  pushTimeoutMs?: number;
}
