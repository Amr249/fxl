import 'server-only';
import { emailCode, emailShell } from '@/lib/email-layout';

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
  async send(to: string, code: string) {
    // Emails are Arabic only, whatever language the portal is shown in.
    const subject = `رمز الدخول إلى فليكس: ${code}`;
    const html = emailShell({
      label: 'بوابة العملاء',
      title: 'رمز الدخول إلى حسابك',
      preheader: `رمز الدخول: ${code}. صالح لمدة 5 دقائق.`,
      intro: 'استخدم الرمز التالي لتسجيل الدخول إلى بوابة عملاء فليكس.',
      main: emailCode(code),
      note: 'الرمز صالح لمدة 5 دقائق. لا تشاركه مع أي أحد.<br>إذا لم تطلب هذا الرمز فتجاهل هذه الرسالة.',
    });
    const text = `رمز الدخول إلى بوابة عملاء فليكس: ${code}
صالح لمدة 5 دقائق. لا تشاركه مع أي أحد.`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [to], subject, html, text }),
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
  // A deployed site never falls back to the on-screen code: a channel that is not set up is an error.
  if (e.NODE_ENV === 'production') throw new Error(`OTP channel "${name}" is not configured`);
  return new DevChannel(name);
}

export const isDevChannel = (name: ChannelName) => getChannel(name) instanceof DevChannel;

/** Local development only: the last code "sent" in this process, shown on the verify screen. */
export const shownDevCode = (destination: string) => devCodes.get(destination);
