import Link from "next/link";
import type { RepairJob, StaffUser } from "@/lib/types";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

export default function MechanicWorkloadDialog({ mechanic, jobs, basePath, onClose, openAssignment }: {
  mechanic: StaffUser;
  jobs: RepairJob[];
  basePath: string;
  onClose: () => void;
  openAssignment: (job: RepairJob) => void;
}) {
  const mechJobs = jobs.filter(
    (j) => j.assigned_mechanic_id === mechanic.id,
  );
  const activeMechJobs = mechJobs.filter(
    (j) => !["delivered", "cancelled"].includes(j.status),
  );
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => onClose()}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <div className="sf-kicker">Mechanic workload</div>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              {mechanic.name}
            </h2>
            <p className="text-xs text-slate-500">
              {mechanic.email} · {activeMechJobs.length} active{" "}
              {activeMechJobs.length === 1 ? "job" : "jobs"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose()}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
        <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
          {activeMechJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              No active repair jobs assigned to this mechanic right now.
            </div>
          ) : (
            activeMechJobs.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-blue-600">
                      {j.job_number}
                    </span>
                    <span className={statusBadgeClass(j.status)}>
                      {statusLabel(j.status)}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-slate-900">
                    {j.vehicle?.year ? `${j.vehicle.year} ` : ""}
                    {j.vehicle?.make} {j.vehicle?.model}
                    {j.vehicle?.plate_number ? ` · ${j.vehicle.plate_number}` : ""}
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    Customer: {j.appointment?.customer?.user?.name || "Walk-in"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openAssignment(j);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 hover:border-blue-400"
                  >
                    Reassign
                  </button>
                  <Link
                    href={`${basePath}/repair-jobs/${j.id}`}
                    className="sf-primary rounded-lg px-3 py-1.5 font-bold"
                  >
                    Open hub →
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
