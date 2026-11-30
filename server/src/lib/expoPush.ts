/** Sends native push notifications through Expo's push service. Used for the phone app. */
export interface DevicePushMessage {
  to: string;
  title: string;
  data: object;
}

export interface DevicePushSender {
  /** Returns the tokens Expo says are no longer valid, so they can be removed. */
  send(messages: DevicePushMessage[]): Promise<string[]>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export class ExpoPushSender implements DevicePushSender {
  async send(messages: DevicePushMessage[]): Promise<string[]> {
    if (messages.length === 0) return [];
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages.map((m) => ({ to: m.to, title: m.title, sound: 'default', data: m.data }))),
    });
    if (!res.ok) throw new Error(`expo push failed: ${res.status}`);
    const body = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const dead: string[] = [];
    (body.data ?? []).forEach((ticket, i) => {
      if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') dead.push(messages[i].to);
    });
    return dead;
  }
}
