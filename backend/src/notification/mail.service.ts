import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  isConfigured(): boolean {
    return Boolean(process.env.SMTP_HOST?.trim());
  }

  async sendMail(message: MailMessage): Promise<boolean> {
    if (
      process.env.NODE_ENV === 'test' ||
      /\.(test|local|example)$/i.test(message.to.trim()) ||
      /@example\.com$/i.test(message.to.trim())
    ) {
      this.logger.debug(
        `Skipping email to non-deliverable/test recipient ${message.to}`,
      );
      return false;
    }

    const host = process.env.SMTP_HOST?.trim();
    if (!host) {
      if (process.env.NODE_ENV !== 'test') {
        this.logger.debug(
          `SMTP_HOST not configured; skipping email "${message.subject}" to ${message.to}`,
        );
      }
      return false;
    }

    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const secure =
        process.env.SMTP_SECURE === 'true' || port === 465;
      const user = process.env.SMTP_USER?.trim();
      const pass = process.env.SMTP_PASS?.trim();
      const from =
        process.env.SMTP_FROM?.trim() || 'ShopFlow <no-reply@shopflow.local>';

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        ...(user && pass ? { auth: { user, pass } } : {}),
      });

      await transporter.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `Failed to send email "${message.subject}" to ${message.to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  async sendExpoPush(
    pushToken: string | null | undefined,
    title: string,
    body: string,
    data?: Record<string, unknown>,
  ): Promise<boolean> {
    if (
      !pushToken ||
      (!pushToken.startsWith('ExponentPushToken[') &&
        !pushToken.startsWith('ExpoPushToken['))
    ) {
      return false;
    }

    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: pushToken,
          sound: 'default',
          title,
          body,
          data,
        }),
      });
      if (!response.ok) {
        this.logger.warn(
          `Expo push request returned status ${response.status}`,
        );
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(
        `Failed to dispatch Expo push notification: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
