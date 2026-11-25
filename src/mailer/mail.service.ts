import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly appName = process.env.APP_NAME ?? 'AI-BBI';

  private readonly transporter = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      })
    : null;

  async sendOtp(email: string, otp: string): Promise<void> {
    if (!this.transporter) {
      // Local development without an email server: print the code once, clearly marked.
      if (process.env.NODE_ENV === 'production') {
        throw new Error('SMTP is not configured');
      }
      this.logger.warn(`SMTP is not configured. Development sign-in code for ${email}: ${otp}`);
      return;
    }

    await this.transporter.sendMail({
      from: process.env.SMTP_FROM,
      to: email,
      subject: `Your ${this.appName} sign-in code`,
      text: `Your ${this.appName} code is ${otp}. It expires in 10 minutes.\n\nIf you didn't ask for this code, you can ignore this email.`,
      html: `<p>Your ${this.appName} code is</p><p style="font-size:24px;font-weight:600;letter-spacing:4px">${otp}</p><p>It expires in 10 minutes.</p><p style="color:#5a6478">If you didn't ask for this code, you can ignore this email.</p>`,
    });
  }
}
