import { Logger } from '@nestjs/common';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}
export interface MailPort {
  send(msg: MailMessage): Promise<void>;
}
export const MAIL = Symbol('MAIL');

export class ConsoleMail implements MailPort {
  private readonly logger = new Logger('Mail');
  async send(msg: MailMessage) {
    this.logger.log(`[console] to=${msg.to} subject=${msg.subject}\n${msg.text}`);
  }
}

/** Resend REST. 초대·변환 완료 같은 저빈도 알림 */
export class ResendMail implements MailPort {
  constructor(private readonly apiKey: string, private readonly from: string) {}
  async send(msg: MailMessage) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [msg.to], subject: msg.subject, text: msg.text }),
    });
    if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
  }
}
