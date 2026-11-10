import { buildApp } from './app';
import { config } from './config';
import { createPool } from './db';
import { createRedis } from './redis';
import { ConsoleSms, Msg91Sms } from './lib/sms';
import { WebPushSender } from './lib/push';

const deps = {
  db: createPool(config.databaseUrl),
  redis: createRedis(config.redisUrl),
  sms: config.smsDriver === 'msg91' ? new Msg91Sms() : new ConsoleSms(),
  push: new WebPushSender(),
};

const app = await buildApp(deps);
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`Spark API listening on :${config.port}`);
