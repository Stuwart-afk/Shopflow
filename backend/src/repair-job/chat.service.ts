import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationService } from '../notification/notification.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export type Actor = { userId: string; role: string };
const advisor = 'service_advisor';
// ca = customer/advisors, cm = customer/mechanic, am = advisors/mechanic.
// The suffix only identifies the assignment and is never a role identifier.
const channels: Record<string, string[]> = {
  customer: ['ca', 'cm'],
  mechanic: ['am', 'cm'],
  [advisor]: ['ca', 'am'],
};
const select = {
  id: true,
  job_number: true,
  chat_epoch: true,
  work_started_at: true,
  status: true,
  assigned_mechanic_id: true,
  assigned_mechanic: { select: { name: true } },
  vehicle: { select: { make: true, model: true, plate_number: true } },
  appointment: {
    select: {
      customer: { select: { user_id: true, user: { select: { name: true } } } },
    },
  },
} as const;
type Job = Prisma.RepairJobGetPayload<{ select: typeof select }>;
function scope(a: Actor, id?: string): Prisma.RepairJobWhereInput {
  if (!channels[a.role]) throw new ForbiddenException();
  return {
    id,
    checked_in_at: { not: null },
    ...(a.role === 'mechanic'
      ? { assigned_mechanic_id: a.userId }
      : a.role === 'customer'
        ? { appointment: { customer: { user_id: a.userId } } }
        : {}),
  };
}
function key(j: Job, c: string) {
  return c === 'ca' ? c : c + '-' + j.chat_epoch;
}
function locked(j: Job, c: string) {
  if (['delivered', 'cancelled'].includes(j.status)) return 'Job closed';
  if (c !== 'ca' && !j.assigned_mechanic_id)
    return 'Waiting for mechanic assignment';
  if (c === 'cm' && !j.work_started_at) return 'Available when repair starts';
  return null;
}
const received = (a: Actor) => ({
  sender_role: { not: a.role },
  reads: { none: { user_id: a.userId } },
});
@Injectable()
export class ChatService {
  constructor(
    private db: PrismaService,
    private alerts: NotificationService,
    private live: RealtimeService,
  ) {}
  async list(a: Actor) {
    const jobs = await this.db.repairJob.findMany({
      where: scope(a),
      select,
      orderBy: { updated_at: 'desc' },
    });
    if (!jobs.length) return [];
    const allowed = channels[a.role];
    const claims =
      a.role === advisor
        ? await this.db.chatClaim.findMany({
            where: {
              expires_at: { gt: new Date() },
              advisor: { is_active: true, role: advisor },
            },
            select: {
              job_id: true,
              thread: true,
              advisor_id: true,
              advisor: { select: { name: true } },
            },
          })
        : [];
    const holders = new Map(
      claims.map((c) => [
        c.job_id + '/' + c.thread,
        { name: c.advisor.name, mine: c.advisor_id === a.userId },
      ]),
    );
    const where = {
      job_id: { in: jobs.map((j) => j.id) },
      OR: allowed.map((c) => ({
        thread: c === 'ca' ? c : { startsWith: c + '-' },
      })),
    };
    const [groups, counts] = await Promise.all([
      this.db.chatMessage.groupBy({
        by: ['job_id', 'thread'],
        where,
        _max: { id: true },
      }),
      this.db.chatMessage.groupBy({
        by: ['job_id', 'thread'],
        where: { ...where, ...received(a) },
        _count: true,
      }),
    ]);
    const latest = await this.db.chatMessage.findMany({
      where: { id: { in: groups.map((g) => g._max.id!) } },
      select: {
        job_id: true,
        thread: true,
        body: true,
        created_at: true,
        mechanic_name: true,
      },
    });
    const unread = new Map(
      counts.map((x) => [x.job_id + '/' + x.thread, x._count]),
    );
    const byJob = new Map<string, Map<string, (typeof latest)[number]>>();
    for (const m of latest) {
      const rows =
        byJob.get(m.job_id) ?? new Map<string, (typeof latest)[number]>();
      rows.set(m.thread, m);
      byJob.set(m.job_id, rows);
    }
    return jobs.flatMap((j) => {
      const rows =
        byJob.get(j.id) ?? new Map<string, (typeof latest)[number]>();
      const keys = new Set(allowed.map((c) => key(j, c)));
      if (a.role !== 'mechanic') for (const t of rows.keys()) keys.add(t);
      return Array.from(keys).flatMap((thread) => {
        const c = thread.slice(0, 2),
          last = rows.get(thread),
          past = thread !== key(j, c);
        const reason = past ? 'Previous assignment' : locked(j, c);
        if (
          !last &&
          (reason === 'Job closed' || (a.role === 'mechanic' && reason))
        )
          return [];
        const peer =
          c === 'ca'
            ? a.role === advisor
              ? 'customer'
              : 'advisor'
            : c === 'am'
              ? a.role === advisor
                ? 'mechanic'
                : 'advisor'
              : a.role === 'customer'
                ? 'mechanic'
                : 'customer';
        const v = j.vehicle;
        return [
          {
            jobId: j.id,
            viewerId: a.userId,
            handler: reason ? undefined : holders.get(j.id + '/' + thread),
            job: j.job_number,
            thread,
            peer,
            name:
              peer === 'advisor'
                ? 'Service advisors'
                : peer === 'customer'
                  ? j.appointment.customer.user.name
                  : (past ? last?.mechanic_name : j.assigned_mechanic?.name) ||
                    'Mechanic',
            vehicle: [v.make, v.model, v.plate_number].join(' '),
            reason,
            preview: last?.body.slice(0, 100),
            at: last?.created_at,
            unread: unread.get(j.id + '/' + thread) || 0,
          },
        ];
      });
    });
  }
  private async access(
    tx: Prisma.TransactionClient,
    a: Actor,
    id: string,
    t: string,
    write = false,
  ) {
    const j = await tx.repairJob.findFirst({ where: scope(a, id), select });
    const c = t.slice(0, 2);
    if (!j || !channels[a.role].includes(c)) throw new ForbiddenException();
    if (t !== key(j, c)) {
      if (
        write ||
        a.role === 'mechanic' ||
        !(await tx.chatMessage.findFirst({
          where: { job_id: id, thread: t },
          select: { id: true },
        }))
      )
        throw new ForbiddenException();
    } else if (
      locked(j, c) &&
      (write || !['delivered', 'cancelled'].includes(j.status))
    )
      throw new ForbiddenException();
    return j;
  }
  async messages(a: Actor, id: string, t: string, before?: number) {
    await this.access(this.db, a, id, t);
    const rows = await this.db.chatMessage.findMany({
      where: { job_id: id, thread: t, id: before ? { lt: before } : undefined },
      orderBy: { id: 'desc' },
      take: 60,
      select: {
        id: true,
        created_at: true,
        body: true,
        sender: { select: { name: true } },
        sender_role: true,
        sender_id: true,
        reads: { where: { user_id: a.userId }, select: { user_id: true } },
        _count: { select: { reads: true } },
      },
    });
    return rows.reverse().map((m) => ({
      id: m.id,
      at: m.created_at,
      body: m.body,
      name: m.sender.name,
      mine: m.sender_id === a.userId,
      outgoing: m.sender_role === a.role,
      seen: m.reads.length > 0,
      read: m._count.reads > 0,
    }));
  }
  private signal(j: Job, t: string) {
    const users: string[] = [];
    if (t.startsWith('c')) users.push(j.appointment.customer.user_id);
    if (t !== 'ca' && t === key(j, t.slice(0, 2)) && j.assigned_mechanic_id)
      users.push(j.assigned_mechanic_id);
    this.live.chatChanged(users, t.slice(0, 2) !== 'cm');
  }
  async read(a: Actor, id: string, t: string, ids: number[]) {
    const job = await this.access(this.db, a, id, t);
    const rows = await this.db.chatMessage.findMany({
      where: { job_id: id, thread: t, id: { in: ids }, ...received(a) },
      select: { id: true },
    });
    if (rows.length) {
      await this.db.chatRead.createMany({
        data: rows.map((m) => ({ message_id: m.id, user_id: a.userId })),
        skipDuplicates: true,
      });
      this.signal(job, t);
    }
    return { ok: true };
  }
  // All claims and sends take the same job row lock to serialize competing advisors.
  private async setHandler(
    tx: Prisma.TransactionClient,
    a: Actor,
    id: string,
    t: string,
    take: boolean,
  ) {
    const key = { job_id: id, thread: t };
    const current = await tx.chatClaim.findUnique({
      where: { job_id_thread: key },
      include: { advisor: { select: { is_active: true, role: true } } },
    });
    if (
      current &&
      current.advisor_id !== a.userId &&
      current.advisor.is_active &&
      current.advisor.role === advisor &&
      current.expires_at > new Date()
    )
      throw new ConflictException(
        'Another advisor is handling this conversation',
      );
    if (!take) {
      await tx.chatClaim.deleteMany({
        where: { ...key, advisor_id: a.userId },
      });
      return;
    }
    const data = {
      advisor_id: a.userId,
      expires_at: new Date(Date.now() + 15 * 60_000),
    };
    await tx.chatClaim.upsert({
      where: { job_id_thread: key },
      create: { ...key, ...data },
      update: data,
    });
  }
  async claim(a: Actor, id: string, t: string, take: boolean) {
    if (a.role !== advisor) throw new ForbiddenException();
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM repair_jobs WHERE id = ${id} FOR UPDATE`;
      await this.access(tx, a, id, t, true);
      await this.setHandler(tx, a, id, t, take);
    });
    this.live.chatChanged([], true);
    return { ok: true };
  }
  async send(a: Actor, id: string, t: string, body: string, clientId: string) {
    body = body.trim();
    if (!body) throw new BadRequestException();
    const result = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM repair_jobs WHERE id = ${id} FOR UPDATE`;
      const j = await this.access(tx, a, id, t, true);
      const prior = await tx.chatMessage.findUnique({
        where: {
          sender_id_client_id: { sender_id: a.userId, client_id: clientId },
        },
      });
      if (prior) {
        if (prior.job_id !== id || prior.thread !== t || prior.body !== body)
          throw new ConflictException();
        return { id: prior.id };
      }
      if (a.role === advisor) await this.setHandler(tx, a, id, t, true);
      const msg = await tx.chatMessage.create({
        data: {
          job_id: id,
          thread: t,
          mechanic_name: t === 'ca' ? null : j.assigned_mechanic?.name,
          sender_id: a.userId,
          sender_role: a.role,
          body,
          client_id: clientId,
        },
      });
      const channel = t.slice(0, 2);
      const recipient =
        channel !== 'cm' && a.role !== advisor
          ? null
          : channel !== 'ca' && a.role !== 'mechanic'
            ? j.assigned_mechanic_id
            : j.appointment.customer.user_id;
      return { id: msg.id, recipient, job: j };
    });
    if (result.job) {
      const chat = { chat_job_id: id, chat_thread: t };
      const text = 'New message for ' + result.job.job_number;
      const notify = result.recipient
        ? this.alerts.notifyUser(result.recipient, 'repair_message', text, {
            pushTitle: 'ShopFlow messages',
            chat,
          })
        : this.alerts.notifyRoles(
            [advisor],
            'repair_message',
            text,
            'ShopFlow messages',
            chat,
          );
      await notify.catch(() => console.warn('Chat notification failed'));
      this.signal(result.job, t);
    }
    return { id: result.id };
  }
}
