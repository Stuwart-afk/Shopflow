"use client";

import Appointments from "@/components/Appointments";
import InspectorsContent from "../../advisor/inspectors/InspectorsContent";
import Link from "next/link";
import { useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import OperationsPage from "@/components/OperationsPage";

type OversightTab =
  "jobs" | "appointments" | "mechanics" | "quality" | "inspectors";

export default function AdminOperationsPage() {
  const [tab, setTab] = useState<OversightTab>("jobs");

  return (
    <StaffFrame role="admin" active="Live operations">
      <div className="border-b border-slate-200 bg-white px-5 pt-4 lg:px-8 xl:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["jobs", "Repair jobs"],
                ["appointments", "Appointments"],
                ["mechanics", "Mechanics"],
                ["inspectors", "Inspectors"],
                ["quality", "Quality & release"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`border-b-2 px-3 pb-3 text-xs font-bold transition-colors ${
                  tab === key
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Link
            href="/admin/appointments"
            className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
          >
            Full appointment calendar →
          </Link>
        </div>
      </div>

      {tab === "jobs" && (
        <OperationsPage
          key="jobs"
          embedded
          role="admin"
          active="Live operations"
          kind="jobs"
          title="Workshop repair jobs"
          description="Owner oversight across all repair stages, assignments, and releases."
        />
      )}
      {tab === "appointments" && <Appointments admin embedded />}
      {tab === "inspectors" && <InspectorsContent admin embedded />}
      {tab === "quality" && (
        <OperationsPage
          embedded
          role="admin"
          active="Live operations"
          kind="quality"
          title="Quality & release"
          description="Review inspection outcomes and release vehicles that passed."
        />
      )}
      {tab === "mechanics" && (
        <OperationsPage
          key="mechanics"
          embedded
          role="admin"
          active="Live operations"
          kind="mechanics"
          title="Mechanic bay workload"
          description="Monitor active assignments, in-progress volume, and completed repairs."
        />
      )}
    </StaffFrame>
  );
}
