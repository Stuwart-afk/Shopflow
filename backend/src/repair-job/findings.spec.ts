import { findingDecision } from './findings.js';

describe('additional work decisions', () => {
  it.each([
    [['approved', 'pending'], true, 'awaiting_customer'],
    [['approved', 'approved'], true, 'approved'],
    [['approved', 'rejected'], true, 'clearance_required'],
    [['approved', 'deferred'], true, 'clearance_required'],
    [['rejected'], true, 'clearance_required'],
    [['approved', 'deferred'], false, 'partial'],
    [['rejected'], false, 'rejected'],
    [['deferred'], false, 'deferred'],
  ] as [string[], boolean, string][])(
    'handles %j with blocking=%s',
    (decisions, blocking, expected) => {
      expect(
        findingDecision(
          decisions.map((decision) => ({ decision })),
          blocking,
        ),
      ).toBe(expected);
    },
  );
});
