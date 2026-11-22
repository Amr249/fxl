import 'server-only';

// Strategy: one interface, one class per way of delivering a code. The customer picks the channel.
export type ChannelName = 'whatsapp' | 'email';

export interface OtpChannel {
  readonly name: ChannelName;
  send(to: string, code: string, locale: 'ar' | 'en'): Promise<boolean>;
}

class WhatsAppCloudChannel implements OtpChannel {
  readonly name = 'whatsapp' as const;
  constructor(private token: string, private phoneNumberId: string, private template: string) {}
  async send(to: string, code: string, locale: 'ar' | 'en') {
    // Meta "authentication" template: body {{1}} = code, copy-code button parameter = code
    const res = await fetch(`https://graph.facebook.com/v21.0/${this.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: to.replace('+', ''),
        type: 'template',
        template: {
          name: this.template,
          language: { code: locale === 'en' ? 'en' : 'ar' },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      }),
    });
    if (!res.ok) console.error('[otp] whatsapp send failed', res.status, await res.text().catch(() => ''));
    return res.ok;
  }
}

class ResendEmailChannel implements OtpChannel {
  readonly name = 'email' as const;
  constructor(private apiKey: string, private from: string) {}
  async send(to: string, code: string, locale: 'ar' | 'en') {
    const ar = locale !== 'en';
    const subject = ar ? `رمز الدخول إلى فليكس: ${code}` : `Your FXL sign-in code: ${code}`;
    const html = `<div dir="${ar ? 'rtl' : 'ltr'}" style="font-family:Tahoma,Arial,sans-serif;font-size:16px;color:#1B1530">
      <p>${ar ? 'رمز الدخول إلى بوابة عملاء فليكس:' : 'Your code for the FXL client portal:'}</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#452874">${code}</p>
      <p style="color:#6E687C">${ar ? 'صالح لمدة 5 دقائق. لا تشارك الرمز مع أي أحد.' : 'Valid for 5 minutes. Do not share it with anyone.'}</p></div>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [to], subject, html }),
    });
    if (!res.ok) console.error('[otp] email send failed', res.status, await res.text().catch(() => ''));
    return res.ok;
  }
}

/** Development only: no provider configured, so the code is printed and shown on the verify screen. */
const g = globalThis as unknown as { __devCodes?: Map<string, string> };
export const devCodes = (g.__devCodes ??= new Map<string, string>());

class DevChannel implements OtpChannel {
  constructor(readonly name: ChannelName) {}
  async send(to: string, code: string) {
    console.log(`\n[otp:dev] ${this.name} → ${to}: ${code}\n`);
    devCodes.set(to, code);
    return true;
  }
}

export function getChannel(name: ChannelName): OtpChannel {
  const e = process.env;
  if (name === 'whatsapp' && e.WHATSAPP_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID)
    return new WhatsAppCloudChannel(e.WHATSAPP_TOKEN, e.WHATSAPP_PHONE_NUMBER_ID, e.WHATSAPP_OTP_TEMPLATE ?? 'fxl_login_code');
  if (name === 'email' && e.RESEND_API_KEY) return new ResendEmailChannel(e.RESEND_API_KEY, e.EMAIL_FROM ?? 'FXL <no-reply@fxl.example>');
  // DEMO_OTP_CODE: test deployments only. Every code is that fixed number and the verify page shows it.
  if (e.NODE_ENV === 'production' && !e.DEMO_OTP_CODE) throw new Error(`OTP channel "${name}" is not configured`);
  return new DevChannel(name);
}

export const isDevChannel = (name: ChannelName) => getChannel(name) instanceof DevChannel;

/** The code to show on screen for a dev / demo channel: the fixed DEMO_OTP_CODE, else the last code sent in this process. */
export const shownDevCode = (destination: string) => process.env.DEMO_OTP_CODE || devCodes.get(destination);
