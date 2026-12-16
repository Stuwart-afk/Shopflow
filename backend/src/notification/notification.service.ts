import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from './mail.service.js';

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  listMine(userId: string) {
    return this.prisma.notification.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: 50,
    });
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, user_id: userId },
    });
    if (!notification) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({
      where: { id },
      data: { read_at: new Date() },
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { user_id: userId, read_at: null },
      data: { read_at: new Date() },
    });
    return { updated: result.count };
  }

  async registerPushToken(userId: string, token: string) {
    const cleaned = token.trim();
    await this.prisma.$transaction(async tx=>{
      if(cleaned)await tx.user.updateMany({where:{expo_push_token:cleaned,id:{not:userId}},data:{expo_push_token:null}})
      await tx.user.update({where:{id:userId},data:{expo_push_token:cleaned||null}})
    })
    return { registered: Boolean(cleaned) };
  }

  async notifyUser(
    userId: string,
    type: string,
    message: string,
    options?: {
      emailSubject?: string;
      emailText?: string;
      emailHtml?: string;
      pushTitle?: string;
      data?: Record<string, unknown>;
      chat?: { chat_job_id: string; chat_thread: string };
    },
  ) {
    const notification = await this.prisma.notification.create({
      data: { user_id: userId, type, message, ...options?.chat },
    });

    if (this.mailService) {
      const recipient = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true, expo_push_token: true },
      });
      if (recipient) {
        if (options?.emailSubject) {
          void this.mailService.sendMail({
            to: recipient.email,
            subject: options.emailSubject,
            text:
              options.emailText ??
              `Hello ${recipient.name},\n\n${message}\n\n— ShopFlow Workshop`,
            ...(options.emailHtml ? { html: options.emailHtml } : {}),
          });
        }
        if (recipient.expo_push_token) {
          void this.mailService.sendExpoPush(
            recipient.expo_push_token,
            options?.pushTitle ?? 'ShopFlow Update',
            message,
            options?.chat ? {...options.chat, recipient:userId,notificationId:notification.id} : options?.data,
          );
        }
      }
    }

    return notification;
  }

  async notifyRoles(
    roles: string[],
    type: string,
    message: string,
    pushTitle = 'ShopFlow Staff Alert',
    chat?: { chat_job_id: string; chat_thread: string },
  ) {
    const staffUsers = await this.prisma.user.findMany({
      where: { role: { in: roles }, is_active: true },
      select: { id: true, expo_push_token: true },
    });
    if (!staffUsers.length) return;

    await this.prisma.notification.createMany({
      data: staffUsers.map((user) => ({
        user_id: user.id,
        ...chat,
        type,
        message,
      })),
    });

    if (this.mailService) {
      for (const staff of staffUsers) {
        if (staff.expo_push_token) {
          void this.mailService.sendExpoPush(
            staff.expo_push_token,
            pushTitle,
            message,
            chat,
          );
        }
      }
    }
  }
}
