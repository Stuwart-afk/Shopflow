import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertCanReturnFromQualityCheck,
  assertInspectionSubmittedForEstimate,
  REPAIR_JOB_TRANSITIONS,
  summarizeAllEstimateStatements,
} from './repair-job.domain.js';

describe('RepairJobDomain (DDD Business Rules)', () => {
  it('allows awaiting_approval -> cancelled and on_hold -> scheduled', () => {
    expect(REPAIR_JOB_TRANSITIONS.awaiting_approval).toContain('cancelled');
    expect(REPAIR_JOB_TRANSITIONS.on_hold).toContain('scheduled');
  });

  it('blocks preparing an estimate unless inspection report is submitted', () => {
    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: null,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: { status: 'draft' },
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: { status: 'submitted' },
      }),
    ).not.toThrow();

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'on_hold',
        inspection_report: { status: 'submitted' },
        hasMechanicRevisionProposal: false,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'on_hold',
        inspection_report: { status: 'submitted' },
        hasMechanicRevisionProposal: true,
      }),
    ).not.toThrow();

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'awaiting_approval',
        inspection_report: { status: 'submitted' },
      }),
    ).toThrow(BadRequestException);
  });

  it('rolls up approved totals across Statement #1 and Statement #2 while preserving deferred/rejected items', () => {
    const summary = summarizeAllEstimateStatements([
      {
        items: [
          { decision: 'approved', item_type: 'labor', quantity: 1, unit_price: 500 },
          { decision: 'deferred', item_type: 'part', quantity: 1, unit_price: 900 },
          { decision: 'rejected', item_type: 'part', quantity: 1, unit_price: 300 },
        ],
      },
      {
        items: [
          { decision: 'approved', item_type: 'part', quantity: 2, unit_price: 400 },
        ],
      },
    ]);
    expect(summary.hasPending).toBe(false);
    expect(summary.status).toBe('approved');
    expect(summary.approvedLabor).toBe(500);
    expect(summary.approvedParts).toBe(800);
    expect(summary.approvedTotal).toBe(1300);
  });

  it('blocks service_advisor from returning QC work to mechanic while allowing admin override', () => {
    expect(() => assertCanReturnFromQualityCheck('service_advisor')).toThrow(
      ForbiddenException,
    );
    expect(() => assertCanReturnFromQualityCheck('admin')).not.toThrow();
  });
});
