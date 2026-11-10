import { config } from '../config';

export interface SmsSender {
  send(phone: string, code: string): Promise<void>;
}

export class ConsoleSms implements SmsSender {
  private codes = new Map<string, string>();

  async send(phone: string, code: string): Promise<void> {
    this.codes.set(phone, code);
    if (config.isDevLike) console.log(`[sms] OTP for ${phone}: ${code}`);
  }

  lastCode(phone: string): string | undefined {
    return this.codes.get(phone);
  }
}

export class Msg91Sms implements SmsSender {
  async send(phone: string, code: string): Promise<void> {
    const mobile = phone.replace('+', '');
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', config.msg91TemplateId);
    url.searchParams.set('mobile', mobile);
    url.searchParams.set('otp', code);
    const res = await fetch(url, { method: 'POST', headers: { authkey: config.msg91AuthKey } });
    if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
  }
}
