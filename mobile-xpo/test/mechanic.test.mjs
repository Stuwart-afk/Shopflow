import { test } from "node:test";
import assert from "node:assert/strict";
import {
  timingState,
  jobPriorityRank,
  sortMechanicJobs,
  manilaTime,
  qcRequirement,
} from "../src/screens/mechanic/mechanicHelpers.ts";

const approved = { estimate: { items: [{ id: "a", decision: "approved" }] } };
const start = "2030-01-03T08:00:00Z";
const now = Date.parse(start);
const later = new Date(now + 3600000).toISOString();
test("proposed finish is distinct from the time the customer sees", () => {
  const job = {
    status: "scheduled",
    completion_proposal: { state: "pending", at: later },
  };
  assert.equal(timingState(job, now).label, "Awaiting advisor");
  assert.equal(
    timingState({ ...job, estimated_completion_at: start }, now).tone,
    "danger",
  );
  assert.equal(timingState(job, Date.parse(later)).label, "Proposal expired");
  assert.equal(
    timingState(
      { ...job, completion_proposal: { state: "clarification", at: later } },
      now,
    ).label,
    "Update requested",
  );
  assert.equal(
    timingState({ estimated_completion_at: later }, now).label,
    "Confirmed",
  );
  assert.match(manilaTime(start), /4:00\s*PM/i);
});
test("return for correction, overdue, active and queued jobs are prioritized without mutating the list", () => {
  const jobs = [
    { status: "scheduled" },
    { status: "in_progress" },
    { status: "on_hold", estimated_completion_at: "2000-01-01T04:00Z" },
    { status: "in_progress", quality_inspections: [{ outcome: "failed" }] },
  ];
  const order = sortMechanicJobs(jobs);
  assert.deepEqual(order, [jobs[3], jobs[2], jobs[1], jobs[0]]);
  assert.ok(
    jobPriorityRank({ status: "delivered" }) >
      jobPriorityRank({ status: "on_hold" }),
  );
});
test("QC requires approved work and a summary, with a longer explanation for no entries", () => {
  assert.ok(qcRequirement({ work_performed: "x".repeat(30) }));
  for (const [records, min] of [
    [{}, 25],
    [{ parts_used: [{}] }, 10],
    [{ labor_entries: [{}] }, 10],
  ]) {
    const job = { ...approved, ...records };
    assert.ok(
      qcRequirement({
        ...job,
        work_performed: " " + "x".repeat(min - 1) + " ",
      }),
    );
    assert.equal(
      qcRequirement({ ...job, work_performed: "x".repeat(min) }),
      null,
    );
  }
});
