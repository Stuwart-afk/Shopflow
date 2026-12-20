import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { MailService } from '../notification/mail.service.js';
import type {
  StaffDetails,
  CreateStaffAccountDto,
  InvitationDto,
  ApprovalDto,
  ActivateStaffDto,
} from './dto/admin.dto.js';
type DB = Prisma.TransactionClient;
const digest = (code: string) =>
  createHash('sha256').update(code.toUpperCase()).digest('hex');
const lock = async (tx: DB) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shopflow:accounts'))`;
};
export async function authorize(
  tx: DB,
  id: string,
  grant: boolean,
  dto: ApprovalDto,
) {
  const actor = await tx.user.findUnique({ where: { id } });
  if (!actor?.is_active || actor.role !== 'admin')
    throw new ForbiddenException();
  if (
    grant &&
    (!dto.confirm_admin ||
      !dto.admin_password ||
      !(await bcrypt.compare(dto.admin_password, actor.password_hash)))
  )
    throw new ForbiddenException(
      'Confirm administrator access with your current password.',
    );
}
export async function details(p: StaffDetails) {
  let photo = p.photo;
  if (photo) {
    if (!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(photo))
      throw new BadRequestException('Invalid photo.');
    try {
      const image = sharp(Buffer.from(photo.split(',')[1], 'base64'), {
        limitInputPixels: 4000000,
      });
      if (
        !['jpeg', 'png', 'webp'].includes((await image.metadata()).format ?? '')
      )
        throw new Error();
      photo =
        'data:image/jpeg;base64,' +
        (
          await image.rotate().resize(192, 192).jpeg({ quality: 80 }).toBuffer()
        ).toString('base64');
    } catch {
      throw new BadRequestException('Choose a valid JPEG, PNG or WebP image.');
    }
  }
  const names = {
    first_name: p.first_name.trim(),
    last_name: p.last_name.trim(),
    middle_name: p.middle_name?.trim() || null,
    suffix: p.suffix?.trim() || null,
  };
  return {
    name: [names.first_name, names.middle_name, names.last_name, names.suffix]
      .filter(Boolean)
      .join(' '),
    email: p.email,
    fields: { ...names, phone: p.phone, photo },
  };
}
export async function checkEmail(tx: DB, email: string, id?: string) {
  if (
    await tx.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        ...(id ? { id: { not: id } } : {}),
      },
    })
  )
    throw new ConflictException(
      'Email already registered. Check pending and inactive accounts.',
    );
}
const staffSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  is_active: true,
  created_at: true,
  staff_profile: {
    select: {
      number: true,
      first_name: true,
      middle_name: true,
      last_name: true,
      suffix: true,
      phone: true,
      last_login_at: true,
      invitation: true,
      expires_at: true,
      creator: { select: { name: true } },
    },
  },
} satisfies Prisma.UserSelect;
@Injectable()
export class StaffService {
  constructor(
    private db: PrismaService,
    private mail: MailService,
    private live: RealtimeService,
  ) {}
  list() {
    return this.db.user.findMany({
      select: staffSelect,
      orderBy: { created_at: 'desc' },
    });
  }
  async photo(id: string) {
    const p = await this.db.staffProfile.findUnique({
      where: { user_id: id },
      select: { photo: true },
    });
    return { photo: p?.photo ?? null };
  }
  async invite(
    actor: string,
    dto: CreateStaffAccountDto | InvitationDto,
    id?: string,
  ) {
    const info = 'profile' in dto ? await details(dto.profile) : null;
    const cancel = 'action' in dto && dto.action === 'cancel';
    const code = randomBytes(8).toString('hex').toUpperCase();
    const hash = digest(code);
    const invitation = cancel ? 'cancelled' : 'pending';
    const user = await this.db
      .$transaction(async (tx) => {
        await lock(tx);
        const current = id
          ? await tx.user.findUnique({
              where: { id },
              include: { staff_profile: true },
            })
          : null;
        if (
          id &&
          (!current?.staff_profile ||
            current.staff_profile.invitation === 'accepted' ||
            (cancel && current.staff_profile.invitation === 'cancelled'))
        )
          throw new ConflictException(
            'This invitation is no longer pending. Refresh the staff list.',
          );
        const role = 'role' in dto ? dto.role : current!.role;
        await authorize(tx, actor, !cancel && role === 'admin', dto);
        if (info) await checkEmail(tx, info.email);
        const record =
          current ??
          (await tx.user.create({
            data: {
              name: info!.name,
              email: info!.email,
              role,
              is_active: false,
              password_hash: '!invitation',
            },
          }));
        await tx.staffProfile.update({
          where: { user_id: record.id },
          data: {
            ...(info ? { ...info.fields, created_by: actor } : {}),
            invitation,
            code_hash: cancel ? null : hash,
            expires_at: cancel ? null : new Date(Date.now() + 30 * 60000),
          },
        });
        await tx.auditLog.create({
          data: {
            actor_id: actor,
            entity_type: 'user',
            entity_id: record.id,
            action: cancel
              ? 'staff_invitation_cancelled'
              : id
                ? 'staff_invitation_resent'
                : 'staff_invited',
            details: JSON.stringify({ email: record.email, role }),
          },
        });
        return { id: record.id, email: record.email, role };
      })
      .catch((e) => {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        )
          throw new ConflictException('Email already registered.');
        throw e;
      });
    this.live.emit('users', 'staff_invitation_updated', user.id);
    if (cancel) return { id: user.id, delivery: 'cancelled' };
    const base = process.env.STAFF_WEB_URL?.trim()?.replace(/\/$/, '');
    const where = base
      ? base + '/activate-staff'
      : 'the ShopFlow web sign-in page and select Activate staff account';
    const sent = await this.mail
      .sendMail({
        to: user.email,
        subject: 'Activate your ShopFlow staff account',
        text: `You have been invited as a ${user.role.replaceAll('_', ' ')}.\nOpen ${where}.\nUse this email address and the following code within 30 minutes.\n\n${code}\n\nChoose your own password. Never share this code. If you did not expect this invitation, contact the workshop.`,
      })
      .catch(() => false);
    if (!sent) {
      await this.db.staffProfile.updateMany({
        where: { user_id: user.id, code_hash: hash },
        data: { code_hash: null, expires_at: null },
      });
      this.live.emit('users', 'staff_invitation_failed', user.id);
    }
    return { id: user.id, delivery: sent ? 'sent' : 'failed' };
  }
  async activate(dto: ActivateStaffDto) {
    if (Buffer.byteLength(dto.password) > 72)
      throw new BadRequestException(
        'Choose a shorter password (72 bytes maximum).',
      );
    const invalid = () =>
      new BadRequestException(
        'Invalid or expired invitation. Ask the administrator to resend it.',
      );
    const where = {
      invitation: 'pending',
      code_hash: digest(dto.code),
      expires_at: { gt: new Date() },
      user: { email: dto.email, is_active: false, role: { not: 'customer' } },
    };
    const hit = await this.db.staffProfile.findFirst({
      where,
      select: { user_id: true },
    });
    if (!hit) throw invalid();
    const password_hash = await bcrypt.hash(dto.password, 10);
    const id = hit.user_id;
    const result = await this.db.$transaction(async (tx) => {
      await lock(tx);
      const used = await tx.staffProfile.updateMany({
        where: { ...where, user_id: id, expires_at: { gt: new Date() } },
        data: { invitation: 'accepted', code_hash: null, expires_at: null },
      });
      if (used.count !== 1) throw invalid();
      const user = await tx.user.update({
        where: { id },
        data: { password_hash, is_active: true },
        select: { role: true },
      });
      await tx.auditLog.create({
        data: {
          actor_id: id,
          entity_type: 'user',
          entity_id: id,
          action: 'staff_activated',
        },
      });
      return user;
    });
    this.live.emit('users', 'staff_activated', id);
    return result;
  }
}
