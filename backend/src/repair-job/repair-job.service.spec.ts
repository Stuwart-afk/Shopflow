import { describe, expect, it } from 'vitest';
import { transitions } from './repair-job.service.js';

describe('repair status transitions', () => {
  it('allows the normal inspection-to-approval flow', () => {
    expect(transitions.inspection).toContain('awaiting_approval');
    expect(transitions.awaiting_approval).toContain('scheduled');
    expect(transitions.scheduled).toContain('in_progress');
  });

  it('does not allow mechanics to skip approval scheduling', () => {
    expect(transitions.inspection).not.toContain('scheduled');
    expect(transitions.awaiting_approval).not.toContain('in_progress');
  });

  it('does not allow closed jobs to move again', () => {
    expect(transitions.delivered).toEqual([]);
    expect(transitions.cancelled).toEqual([]);
  });
});
