import Link from "next/link";
import type { RepairJob, Customer } from "@/lib/types";
import { statusBadgeClass, statusLabel, formatPeso } from "@/lib/workflow";
import { printReleaseSlip } from "@/lib/printReleaseSlip";

export default function CustomerHistoryDialog({ customer, jobs, basePath, onClose }: {
  customer: Customer;
  jobs: RepairJob[];
  basePath: string;
  onClose: () => void;
}) {
  const customerJobs = jobs
    .filter((j) => j.appointment?.customer_id === customer.id)
    .sort(
      (a, b) =>
        new Date(b.created_at || 0).getTime() -
        new Date(a.created_at || 0).getTime(),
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
            <div className="sf-kicker">Customer profile & history</div>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              {customer.user?.name || customer.name}
            </h2>
            <p className="text-xs text-slate-500">
              {customer.user?.email || customer.email} ·{" "}
              {customer.phone ||
                customer.user?.phone ||
                "No phone recorded"}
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
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Registered vehicles ({customer.vehicles?.length ?? 0})
            </h3>
            {customer.vehicles?.length ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {customer.vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div className="font-bold text-slate-900">
                      {v.year ? `${v.year} ` : ""}
                      {v.make} {v.model}
                    </div>
                    <div className="mt-0.5 font-mono text-slate-600">
                      {v.plate_number || "No plate recorded"}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-slate-500">No vehicles registered.</p>
            )}
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Service & repair history ({customerJobs.length})
            </h3>
            {customerJobs.length === 0 ? (
              <div className="mt-2 rounded-xl border border-dashed border-slate-200 p-5 text-center text-slate-500">
                No repair jobs recorded for this customer yet.
              </div>
            ) : (
              <div className="mt-2 space-y-2.5">
                {customerJobs.map((j) => (
                  <div
                    key={j.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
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
                        {j.appointment?.service?.name || "Repair service"} ·{" "}
                        {j.vehicle?.make} {j.vehicle?.model} ({j.vehicle?.plate_number})
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {j.created_at
                          ? new Date(j.created_at).toLocaleDateString()
                          : ""}
                        {j.estimate
                          ? ` · Est: ${formatPeso(j.estimate.total_amount)} (${statusLabel(j.estimate.status)})`
                          : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {j.status === "delivered" && (
                        <button
                          type="button"
                          onClick={() => printReleaseSlip(j)}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          View / Print receipt
                        </button>
                      )}
                      <Link
                        href={`${basePath}/repair-jobs/${j.id}`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 hover:border-blue-400"
                      >
                        Open hub →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
