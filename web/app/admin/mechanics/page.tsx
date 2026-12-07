"use client";

import OperationsPage from "@/components/OperationsPage";

export default function AdminMechanics() {
  return (
    <OperationsPage
      role="admin"
      active="Mechanics"
      kind="mechanics"
      title="Mechanic workload"
      description="Review active, in-progress, and delivered counts per mechanic and rebalance assignments."
    />
  );
}
