import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  IsOptional,
  IsUUID,
  IsIn,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import sharp from 'sharp';

type Tx = Prisma.TransactionClient;
export const unresolved = [
  'inspection_required',
  'pending_review',
  'under_review',
  'awaiting_customer',
  'clearance_required',
];
export const findingList = {
  omit: { photo: true as const, photo2: true as const, photo3: true as const },
  orderBy: { created_at: 'asc' as const },
};

export class ReportFindingDto {
  @IsOptional() @Matches(/^[a-zA-Z0-9_-]{8,80}$/) request_key?: string;
  @IsOptional() @IsUUID() edit_id?: string;
  @IsString() @Matches(/\S/) @MaxLength(100) title: string;
  @IsString() @Matches(/\S/) @MaxLength(1200) description: string;
  @IsString() @Matches(/\S/) @MaxLength(500) recommendation: string;
  @IsIn(['minor', 'major', 'critical']) severity: string;
  @IsIn(['true', 'false']) blocking: string;
  @Matches(/^\d{1,4}$/) minutes: string;
}
export class ReviewFindingDto {
  @IsIn(['review', 'takeover', 'dismiss', 'clear', 'verify', 'return'])
  action: string;
  @IsString() @MaxLength(600) note: string;
}

export async function evidence(file: Buffer | undefined, severity: string) {
  if (!file) {
    if (severity !== 'minor')
      throw new BadRequestException(
        'Attach a photo for major or safety-critical findings.',
      );
    return null;
  }
  try {
    if (file[0] !== 255 || file[1] !== 216) throw new Error();
    return new Uint8Array(
      await sharp(file, { limitInputPixels: 16000000 })
        .rotate()
        .resize({
          width: 1440,
          height: 1440,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg()
        .toBuffer(),
    );
  } catch {
    throw new BadRequestException('Upload a valid JPEG photo.');
  }
}

export async function lockJob(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM repair_jobs WHERE id = ${id} FOR UPDATE`;
}

export async function report(
  tx: Tx,
  id: string,
  actor: string,
  dto: ReportFindingDto,
  photos: Uint8Array<ArrayBuffer>[],
) {
  await lockJob(tx, id);
  const job = await tx.repairJob.findUnique({ where: { id } });
  if (!job || job.assigned_mechanic_id !== actor)
    throw new ForbiddenException(
      'Only the assigned mechanic can report a finding.',
    );
  if (!job.work_started_at || !['in_progress', 'on_hold'].includes(job.status))
    throw new BadRequestException('Report findings during an active repair.');
  if (!/^\d{1,4}$/.test(dto.minutes))
    throw new BadRequestException(
      'Enter extra minutes or explicitly select zero.',
    );
  const { request_key, edit_id, ...fields } = dto;
  const old = edit_id
    ? await tx.additionalFinding.findFirst({
        where: { id: edit_id, repair_job_id: id, author_id: actor },
        omit: findingList.omit,
      })
    : null;
  if (request_key) {
    const existing = await tx.additionalFinding.findFirst({
      where: { repair_job_id: id, request_key },
      omit: findingList.omit,
    });
    if (existing) return existing;
  }
  if (edit_id && (!old || old.status !== 'pending_review'))
    throw new BadRequestException('Only pending reports can be corrected.');
  if (old?.severity === 'critical' && dto.severity !== 'critical')
    throw new BadRequestException(
      'Critical findings require inspector review.',
    );
  const blocking =
    !!old?.blocking || dto.severity === 'critical' || dto.blocking === 'true';
  const photo_count = photos.length || old?.photo_count || 0;
  if (dto.severity !== 'minor' && !photo_count)
    throw new BadRequestException('Attach photo evidence.');
  const data = {
    ...fields,
    minutes: Number(dto.minutes),
    blocking,
    has_photo: photo_count > 0,
    photo_count,
    ...(photos.length
      ? {
          photo: photos[0],
          photo2: photos[1] ?? null,
          photo3: photos[2] ?? null,
        }
      : {}),
  };
  const finding = old
    ? await tx.additionalFinding.update({
        where: { id: old.id },
        data,
        omit: findingList.omit,
      })
    : await tx.additionalFinding.create({
        data: {
          ...data,
          request_key,
          repair_job_id: id,
          author_id: actor,
          number:
            1 +
            ((
              await tx.additionalFinding.aggregate({
                where: { repair_job_id: id },
                _max: { number: true },
              })
            )._max.number ?? 0),
        },
        omit: findingList.omit,
      });
  if (blocking && job.status === 'in_progress') {
    await tx.repairJob.update({
      where: { id },
      data: { status: 'on_hold', updated_at: new Date() },
    });
    await tx.jobStatusHistory.create({
      data: {
        repair_job_id: id,
        old_status: job.status,
        new_status: 'on_hold',
        changed_by: actor,
        changed_at: new Date(),
      },
    });
  }
  await tx.auditLog.create({
    data: {
      actor_id: actor,
      action: old ? 'finding_corrected' : 'finding_reported',
      entity_type: 'repair_job',
      entity_id: id,
      details: JSON.stringify({ id: finding.id, before: old, after: finding }),
    },
  });
  const recipients = await tx.user.findMany({
    where: {
      is_active: true,
      OR: [
        { role: 'service_advisor' },
        ...(job.assigned_inspector_id
          ? [{ id: job.assigned_inspector_id }]
          : []),
      ],
    },
    select: { id: true },
  });
  if (recipients.length)
    await tx.notification.createMany({
      data: recipients.map((user) => ({
        user_id: user.id,
        type: 'repair_finding',
        message: `New ${dto.severity} finding on ${job.job_number}: ${dto.title}`,
      })),
    });
  return finding;
}

export async function review(
  tx: Tx,
  id: string,
  fid: string,
  actor: string,
  dto: ReviewFindingDto,
  role: string,
) {
  await lockJob(tx, id);
  const f = await tx.additionalFinding.findFirst({
    where: {
      id: fid,
      repair_job_id: id,
      job: { status: { in: ['in_progress', 'on_hold'] } },
    },
    select: {
      id: true,
      status: true,
      severity: true,
      revision_id: true,
      reviewer_id: true,
      number: true,
      job: { select: { assigned_inspector_id: true, job_number: true } },
    },
  });
  if (!f) throw new BadRequestException('Finding unavailable.');
  const { action } = dto;
  const technical = ['verify', 'return'].includes(action);
  if (
    technical
      ? role !== 'vehicle_inspector' || f.job.assigned_inspector_id !== actor
      : role === 'vehicle_inspector'
  )
    throw new ForbiddenException(
      'Only the assigned inspector may verify safety.',
    );
  if (!['review'].includes(action) && !dto.note.trim())
    throw new BadRequestException('Enter a reason for this decision.');
  const allowed: Record<string, string[]> = {
    review: ['pending_review'],
    takeover: ['under_review', 'clearance_required'],
    dismiss: ['pending_review', 'under_review'],
    clear: ['clearance_required'],
    verify: ['inspection_required'],
    return: ['inspection_required'],
  };
  if (!allowed[action]?.includes(f.status))
    throw new BadRequestException('Finding changed. Refresh and try again.');
  if (
    !technical &&
    action !== 'takeover' &&
    f.reviewer_id &&
    f.reviewer_id !== actor
  )
    throw new ForbiddenException('Take over this review with a reason first.');
  const verify =
    f.severity === 'critical' && ['clear', 'dismiss'].includes(action);
  if (verify && !f.job.assigned_inspector_id)
    throw new BadRequestException('Assign a vehicle inspector first.');
  const status = verify
    ? 'inspection_required'
    : action === 'takeover'
      ? f.status
      : action === 'review'
        ? 'under_review'
        : action === 'return'
          ? f.revision_id
            ? 'clearance_required'
            : 'pending_review'
          : action === 'verify'
            ? 'verified'
            : action === 'clear'
              ? 'cleared'
              : 'dismissed';
  const result = await tx.additionalFinding.update({
    where: { id: fid },
    data: {
      status,
      ...(technical
        ? {
            verification_note: dto.note.trim(),
            ...(action === 'return' && !f.revision_id
              ? { reviewer_id: null }
              : {}),
          }
        : { reviewer_id: actor, review_note: dto.note.trim() }),
    },
    omit: findingList.omit,
  });
  const recipient = verify
    ? f.job.assigned_inspector_id
    : technical
      ? f.reviewer_id
      : null;
  if (recipient)
    await tx.notification.create({
      data: {
        user_id: recipient,
        type: 'repair_finding',
        message:
          f.job.job_number +
          ' finding #' +
          f.number +
          ' ' +
          status.replaceAll('_', ' '),
      },
    });
  await tx.auditLog.create({
    data: {
      actor_id: actor,
      action: 'finding_' + action,
      entity_type: 'repair_job',
      entity_id: id,
      details: JSON.stringify({
        fid,
        note: dto.note,
        previous: f.reviewer_id,
        status,
      }),
    },
  });
  return result;
}

export function findingDecision(
  items: { decision: string | null }[],
  blocking: boolean,
) {
  if (items.some((i) => !i.decision || i.decision === 'pending'))
    return 'awaiting_customer';
  if (items.every((i) => i.decision === 'approved')) return 'approved';
  if (blocking) return 'clearance_required';
  if (items.some((i) => i.decision === 'approved')) return 'partial';
  return items.some((i) => i.decision === 'deferred') ? 'deferred' : 'rejected';
}

export async function settle(
  tx: Tx,
  revisionId: string,
  items: { decision: string | null; source_id?: string | null }[],
) {
  const findings = await tx.additionalFinding.findMany({
    where: { revision_id: revisionId, status: 'awaiting_customer' },
    select: { id: true, blocking: true, minutes: true, repair_job_id: true },
  });
  if (
    !findings.length ||
    items.some((i) => !i.decision || i.decision === 'pending')
  )
    return;
  let minutes = 0,
    approved = false;
  for (const f of findings) {
    const lines =
      findings.length === 1 ? items : items.filter((i) => i.source_id === f.id);
    if (!lines.length)
      throw new BadRequestException('Each finding needs quoted work.');
    if (lines.some((i) => i.decision === 'approved')) {
      approved = true;
      minutes += f.minutes;
    }
    await tx.additionalFinding.update({
      where: { id: f.id },
      data: { status: findingDecision(lines, f.blocking) },
      select: { id: true },
    });
  }
  if (approved) {
    const id = findings[0].repair_job_id;
    const job = await tx.repairJob.update({
      where: { id },
      data: {
        eta_review: 'required',
        eta_minutes: { increment: minutes },
        updated_at: new Date(),
      },
    });
    if (job.assigned_mechanic_id)
      await tx.notification.create({
        data: {
          user_id: job.assigned_mechanic_id,
          type: 'repair_status',
          message:
            job.job_number +
            ' additional work approved. Reassess the completion time.',
        },
      });
  }
}
