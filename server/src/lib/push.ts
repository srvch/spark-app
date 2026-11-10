import webpush from 'web-push';
import { config } from '../config';

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  send(sub: PushSubscriptionRecord, payload: object): Promise<void>;
}

export class WebPushSender implements PushSender {
  constructor() {
    if (config.vapidPublicKey && config.vapidPrivateKey) {
      webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
    }
  }

  async send(sub: PushSubscriptionRecord, payload: object): Promise<void> {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
    );
  }
}

export class FakePush implements PushSender {
  sent: { endpoint: string; payload: object }[] = [];
  failWith?: number;

  async send(sub: PushSubscriptionRecord, payload: object): Promise<void> {
    if (this.failWith) {
      const err = new Error('push failed') as Error & { statusCode: number };
      err.statusCode = this.failWith;
      throw err;
    }
    this.sent.push({ endpoint: sub.endpoint, payload });
  }
}
