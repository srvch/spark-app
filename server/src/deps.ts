import type { Redis } from 'ioredis';
import type { Db } from './db';
import type { SmsSender } from './lib/sms';
import type { PushSender } from './lib/push';
import type { DevicePushSender } from './lib/expoPush';
import type { Geocoder } from './lib/geocoder';

export interface Deps {
  db: Db;
  redis: Redis;
  sms: SmsSender;
  push: PushSender;
  /** Native push for the phone app. Left out in tests, so nothing is sent to Expo from them. */
  devicePush?: DevicePushSender;
  geocoder: Geocoder;
  pushTimeoutMs?: number;
}
