import type { Redis } from 'ioredis';
import type { Db } from './db';
import type { SmsSender } from './lib/sms';
import type { PushSender } from './lib/push';
import type { Geocoder } from './lib/geocoder';

export interface Deps {
  db: Db;
  redis: Redis;
  sms: SmsSender;
  push: PushSender;
  geocoder: Geocoder;
  pushTimeoutMs?: number;
}
