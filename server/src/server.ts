import { storeTickets } from './modules/notifications/receipts';
import { buildApp } from './app';
import { assertProductionConfig, config } from './config';
import { createPool } from './db';
import { createRedis } from './redis';
import { ConsoleSms, Msg91Sms } from './lib/sms';
import { WebPushSender } from './lib/push';
import { ExpoPushSender } from './lib/expoPush';
import { NominatimGeocoder } from './lib/geocoder';
import { startRetentionJob } from './jobs/retention';
import { startReminderJob } from './jobs/reminders';
import { startSeriesJob } from './jobs/series';

assertProductionConfig(config);

const db = createPool(config.databaseUrl);
const deps = {
  db,
  redis: createRedis(config.redisUrl),
  sms: config.smsDriver === 'msg91' ? new Msg91Sms() : new ConsoleSms(),
  push: new WebPushSender(),
  devicePush: new ExpoPushSender((tickets) => storeTickets(db, tickets)),
  geocoder: new NominatimGeocoder({ baseUrl: config.geocoderUrl, userAgent: config.geocoderUserAgent }),
};

const app = await buildApp(deps);
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`Spark API listening on :${config.port}`);
startRetentionJob(deps.db);
startReminderJob(deps);
startSeriesJob(deps);
