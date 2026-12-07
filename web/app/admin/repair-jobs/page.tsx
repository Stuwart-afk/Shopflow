"use client";

import OperationsPage from "@/components/OperationsPage";

export default function AdminRepairJobs() {
  return (
    <OperationsPage
      role="admin"
      active="Repair jobs"
      kind="jobs"
      title="Repair job board"
      description="Monitor active shop lanes, inspect job details, and coordinate mechanic assignments."
    />
  );
}
