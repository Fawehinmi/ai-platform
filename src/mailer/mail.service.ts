import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface MailMessage {
  to: string;
  subject: string;
  /** e.g. "Hello Ada," */
  greeting?: string;
  paragraphs: string[];
  action?: { label: string; url: string };
}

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

  get isConfigured(): boolean {
    return this.transporter !== null;
  }

  /** Sign-in codes. Throws if sending fails, because sign-in can't continue without it. */
  async sendOtp(email: string, otp: string): Promise<void> {
    if (!this.transporter) {
      if (process.env.NODE_ENV === 'production') throw new Error('SMTP is not configured');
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

  /** Staff invitations. Returns false if email isn't set up. */
  async sendInvite(email: string, details: { firstName?: string; roleLabels: string[]; signInUrl: string }): Promise<boolean> {
    if (!this.transporter && process.env.NODE_ENV === 'production') throw new Error('SMTP is not configured');
    return this.send({
      to: email,
      subject: `You've been given access to ${this.appName}`,
      greeting: details.firstName ? `Hello ${details.firstName},` : 'Hello,',
      paragraphs: [
        `You now have access to ${this.appName} as: ${details.roleLabels.join(', ')}.`,
        "Sign in with this email address. We'll email you a one-time code each time you sign in.",
      ],
      action: { label: 'Sign in', url: details.signInUrl },
    });
  }

  /**
   * Sends a simple message. Never throws: problems are logged and false is returned,
   * so a failed email never undoes the action that triggered it.
   */
  async send(message: MailMessage): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(`SMTP is not configured, so "${message.subject}" to ${message.to} was not sent.`);
      return false;
    }

    const textParts = [message.greeting, ...message.paragraphs].filter(Boolean) as string[];
    if (message.action) textParts.push(`${message.action.label}: ${message.action.url}`);
    textParts.push(`${this.appName}`);

    const htmlParts = [
      message.greeting ? `<p>${escapeHtml(message.greeting)}</p>` : '',
      ...message.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
      message.action
        ? `<p><a href="${escapeHtml(message.action.url)}" style="display:inline-block;padding:10px 16px;background:#155EEF;color:#ffffff;border-radius:6px;text-decoration:none">${escapeHtml(message.action.label)}</a></p>`
        : '',
      `<p style="color:#5a6478">${escapeHtml(this.appName)}</p>`,
    ];

    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: message.to,
        subject: message.subject,
        text: textParts.join('\n\n'),
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#172033">${htmlParts.join('')}</div>`,
      });
      return true;
    } catch (error) {
      this.logger.error(`Could not send "${message.subject}" to ${message.to}`, (error as Error)?.stack);
      return false;
    }
  }
}
