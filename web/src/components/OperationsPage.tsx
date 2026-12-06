"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";

const labels: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  quality_check: "Quality check",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
};
type Kind =
  | "appointments"
  | "jobs"
  | "mechanics"
  | "customers"
  | "estimates"
  | "quality";

type Props = {
  role: "admin" | "advisor";
  active: string;
  kind: Kind;
  title: string;
  description: string;
};

export default function OperationsPage({
  role,
  active,
  kind,
  title,
  description,
}: Props) {
  const [data, setData] = useState<any>({
    appointments: [],
    jobs: [],
    mechanics: [],
    customers: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [estimateJob, setEstimateJob] = useState<any>(null);
  const [estimateReport, setEstimateReport] = useState<any>(null);
  const [estimateDescription, setEstimateDescription] = useState("");
  const [estimateItems, setEstimateItems] = useState<any[]>([]);
  const [estimateError, setEstimateError] = useState("");
  const [estimateSaving, setEstimateSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await staffApi.staffWorkspace());
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Unable to load live operations data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const action = async (fn: () => Promise<any>) => {
    try {
      await fn();
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Action failed.");
    }
  };
  const blankEstimateItem = (job: any) => ({
    description: "",
    quantity: 1,
    unit_price: 0,
    item_type: "part",
    source_type: "requested_service",
    source_id: job.appointment?.service?.id || "",
    source_label: job.appointment?.service?.name || "Requested service",
  });
  const openEstimateEditor = async (job: any) => {
    setEstimateJob(job);
    setEstimateError("");
    setEstimateDescription(job.estimate?.description || `Estimate for ${job.job_number}`);
    setEstimateItems(
      job.estimate?.items?.length
        ? job.estimate.items.map((item: any) => ({
            ...item,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            source_type: item.source_type || "documented_requirement",
            source_label: item.source_label || "Legacy estimate item",
          }))
        : [blankEstimateItem(job)],
    );
    setEstimateReport(null);
    if (job.inspection_report?.status === "submitted") {
      try {
        setEstimateReport(await staffApi.getInspectionReport(job.id));
      } catch {
        setEstimateError("The submitted inspection report could not be loaded.");
      }
    }
  };
  const saveEstimate = async () => {
    if (!estimateJob || !estimateItems.length) return;
    if (estimateItems.some((item) => !item.description?.trim() || !item.source_label?.trim() || Number(item.quantity) < 1 || Number(item.unit_price) < 0)) {
      setEstimateError("Complete each repair item, quantity, price, and source before sending.");
      return;
    }
    setEstimateSaving(true);
    setEstimateError("");
    try {
      await staffApi.createEstimate(estimateJob.id, {
        description: estimateDescription.trim(),
        labor_amount: 0,
        parts_amount: 0,
        items: estimateItems.map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          item_type: item.item_type,
          source_type: item.source_type,
          source_id: item.source_id || undefined,
          source_label: item.source_label.trim(),
        })),
      });
      setEstimateJob(null);
      await load();
    } catch (e: any) {
      setEstimateError(e?.response?.data?.message || "Unable to send estimate.");
    } finally {
      setEstimateSaving(false);
    }
  };
  const rows = useMemo(
    () =>
      kind === "appointments"
        ? data.appointments
              : kind === "jobs" || kind === "estimates" || kind === "quality"
          ? data.jobs.filter((j: any) =>
              kind === "estimates"
                ? true
                : kind === "quality"
                  ? ["quality_check", "ready_for_pickup", "delivered"].includes(
                      j.status,
                    )
                  : true,
            )
          : kind === "mechanics"
            ? data.mechanics
            : data.customers,
    [data, kind],
  );
  const laborTotal = estimateItems
    .filter((item) => item.item_type === "labor")
    .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  const partsTotal = estimateItems
    .filter((item) => item.item_type === "part")
    .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  return (
    <StaffFrame role={role} active={active}>
      <main className="sf-page p-5 lg:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="sf-kicker">
              {role === "admin" ? "A" : "W"} / {active}
            </div>
            <h1 className="mt-2 text-3xl font-bold">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh data"}
          </button>
        </div>
        {error && (
          <div className="mt-6 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <section className="sf-card mt-8 overflow-x-auto">
          <div className="min-w-0">
            {kind === "appointments" && (
              <>
                <div className="sf-table-head hidden grid-cols-[150px_1.4fr_1fr_130px_190px] gap-3 p-4 md:grid">
                  <span>DATE / TIME</span>
                  <span>CUSTOMER / VEHICLE</span>
                  <span>SERVICE</span>
                  <span>STATUS</span>
                  <span>ACTIONS</span>
                </div>
                {rows.map((a: any) => (
                  <div
                    key={a.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[150px_1.4fr_1fr_130px_190px]"
                  >
                    <span className="font-semibold text-blue-600">
                      {new Date(a.start_at).toLocaleString()}
                    </span>
                    <span>
                      <b>{a.customer?.user?.name || "Customer"}</b>
                      <small className="block text-slate-500">
                        {a.vehicle?.make} {a.vehicle?.model} ·{" "}
                        {a.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>{a.service?.name || "Service"}</span>
                    <span className="sf-status">
                      {labels[a.status] || a.status}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {a.status === "requested" && (
                        <button
                          onClick={() =>
                            action(() => staffApi.confirmAppointment(a.id))
                          }
                          className="sf-primary rounded px-2 py-1 text-[11px] font-bold"
                        >
                          Confirm
                        </button>
                      )}
                      {["requested", "confirmed"].includes(a.status) && (
                        <button
                          onClick={() =>
                            action(() => staffApi.cancelAppointment(a.id))
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </>
            )}
            {(kind === "jobs" ||
              kind === "estimates" ||
              kind === "quality") && (
              <>
                <div className="sf-table-head hidden grid-cols-[130px_1.4fr_1fr_150px_210px] gap-3 p-4 md:grid">
                  <span>JOB</span>
                  <span>VEHICLE / CUSTOMER</span>
                  <span>MECHANIC</span>
                  <span>STATUS</span>
                  <span>WORKFLOW</span>
                </div>
                {rows.map((j: any) => (
                  <div
                    key={j.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[130px_1.4fr_1fr_150px_210px]"
                  >
                    <span className="font-mono font-bold text-blue-600">
                      {j.job_number}
                    </span>
                    <span>
                      <b>
                        {j.vehicle?.make} {j.vehicle?.model}
                      </b>
                      <small className="block text-slate-500">
                        {j.appointment?.customer?.user?.name} ·{" "}
                        {j.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>
                      {j.assigned_mechanic?.name || (
                        <select
                          className="sf-input p-2 text-xs"
                          defaultValue=""
                          onChange={(e) =>
                            e.target.value &&
                            action(() =>
                              staffApi.assignRepairJob(j.id, e.target.value),
                            )
                          }
                        >
                          <option value="">Assign mechanic</option>
                          {data.mechanics.map((m: any) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </span>
                    <span className="sf-status">
                      {labels[j.status] || j.status}
                    </span>
                    <span className="text-slate-500">
                      {j.estimate
                        ? `Estimate ₱${Number(j.estimate.total_amount).toLocaleString()} · ${j.estimate.status}`
                        : "No estimate prepared"}
                      {kind === "estimates" && j.inspection_report?.status === "submitted" && (
                        <span className="mt-1 block font-semibold text-amber-700">
                          {j.inspection_report.findings?.some((f: any) => ["high", "critical"].includes(f.severity))
                            ? "Safety concerns found in inspection"
                            : "Inspection reviewed"}
                        </span>
                      )}
                      {j.inspection_report?.status === "submitted" && (
                        <a
                          className="mt-1 block font-bold text-emerald-700"
                          href={`/advisor/repair-jobs/${j.id}/inspection`}
                        >
                          View inspection report →
                        </a>
                      )}
                      {kind === "estimates" && (
                        <button
                          type="button"
                          onClick={() => openEstimateEditor(j)}
                          className="mt-1 block font-bold text-blue-600"
                        >
                          {j.estimate ? "Revise estimate →" : "Prepare estimate →"}
                        </button>
                      )}
                      <a
                        className="mt-1 block font-bold text-blue-600"
                        href={`${role === "admin" ? "/admin/dashboard" : "/advisor/dashboard"}#repair-jobs`}
                      >
                        Open workflow →
                      </a>
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "mechanics" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.5fr_1.5fr_1fr] gap-3 p-4 md:grid">
                  <span>MECHANIC</span>
                  <span>CONTACT</span>
                  <span>ACTIVE JOBS</span>
                </div>
                {rows.map((m: any) => (
                  <div
                    key={m.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.5fr_1.5fr_1fr]"
                  >
                    <span>
                      <b>{m.name}</b>
                      <small className="block text-slate-500">
                        Mechanic account
                      </small>
                    </span>
                    <span>{m.email}</span>
                    <span className="sf-status">
                      {
                        data.jobs.filter(
                          (j: any) =>
                            j.assigned_mechanic_id === m.id &&
                            !["delivered", "cancelled"].includes(j.status),
                        ).length
                      }{" "}
                      active jobs
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "customers" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.4fr_1.5fr_1fr_1fr] gap-3 p-4 md:grid">
                  <span>CUSTOMER</span>
                  <span>CONTACT</span>
                  <span>VEHICLES</span>
                  <span>ACCOUNT</span>
                </div>
                {rows.map((c: any) => (
                  <div
                    key={c.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.4fr_1.5fr_1fr_1fr]"
                  >
                    <span>
                      <b>{c.user?.name || c.name}</b>
                    </span>
                    <span>
                      {c.user?.email || c.email}
                      <small className="block text-slate-500">
                        {c.phone || c.user?.phone || "No phone recorded"}
                      </small>
                    </span>
                    <span>{c.vehicles?.length ?? 0} registered</span>
                    <span className="sf-status">Active profile</span>
                  </div>
                ))}
              </>
            )}
            {!loading && rows.length === 0 && (
              <div className="p-8 text-sm text-slate-500">
                No records found for this workspace.
              </div>
            )}
          </div>
        </section>
        {estimateJob && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
            <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl lg:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="sf-kicker">W / estimate preparation</div>
                  <h2 className="mt-2 text-2xl font-bold">{estimateJob.estimate ? "Revise estimate" : "Prepare estimate"}</h2>
                  <p className="mt-1 text-sm text-slate-500">{estimateJob.job_number} · {estimateJob.vehicle?.make} {estimateJob.vehicle?.model} · {estimateJob.appointment?.customer?.user?.name || "Customer"}</p>
                </div>
                <button type="button" onClick={() => setEstimateJob(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close</button>
              </div>
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                High and critical inspection findings are safety concerns for review. They are not repair authorization; only the customer can authorize the current estimate.
              </div>
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"><span className="font-bold text-slate-700">Customer-requested service:</span> <span className="text-slate-600">{estimateJob.appointment?.service?.name || "Not recorded"}</span><p className="mt-1 text-xs text-slate-500">Requested-service estimate items must reference this service.</p></div>
              {estimateReport && <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50 p-4"><div className="text-xs font-bold uppercase text-amber-800">Submitted inspection findings</div><div className="mt-3 grid gap-3 md:grid-cols-2">{estimateReport.findings?.map((finding: any) => <div key={finding.id} className="rounded-lg bg-white p-3 text-sm"><div className="flex justify-between gap-2"><b>{finding.component}</b><span className={`text-xs font-bold uppercase ${["high", "critical"].includes(finding.severity) ? "text-red-700" : "text-amber-700"}`}>{finding.severity}{["high", "critical"].includes(finding.severity) ? " · SAFETY CONCERN" : ""}</span></div><p className="mt-1 text-slate-600">{finding.description}</p><p className="mt-1 text-xs text-slate-500">Recommendation: {finding.recommendation}</p></div>)}</div></div>}
              {estimateError && <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{estimateError}</div>}
              <label className="mt-5 block text-xs font-bold text-slate-600">Estimate description<textarea value={estimateDescription} onChange={(event) => setEstimateDescription(event.target.value)} className="sf-input mt-2 min-h-20 w-full p-3 text-sm" placeholder="Summarize the proposed work" /></label>
              <div className="mt-5 space-y-4"><div className="flex items-center justify-between"><h3 className="font-bold">Proposed repairs</h3><button type="button" onClick={() => setEstimateItems((items) => [...items, blankEstimateItem(estimateJob)])} className="text-xs font-bold text-blue-600">+ Add repair item</button></div>
                {estimateItems.map((item, index) => <div key={index} className="rounded-xl border border-slate-200 p-4"><div className="grid gap-3 md:grid-cols-[2fr_110px_130px_140px]">
                  <label className="text-xs font-bold text-slate-600">Repair item<input value={item.description} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, description: event.target.value } : current))} className="sf-input mt-2 w-full p-3 text-sm" placeholder="Replace brake pads" /></label>
                  <label className="text-xs font-bold text-slate-600">Type<select value={item.item_type} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, item_type: event.target.value } : current))} className="sf-input mt-2 w-full p-3 text-sm"><option value="part">Part</option><option value="labor">Labor</option></select></label>
                  <label className="text-xs font-bold text-slate-600">Quantity<input type="number" min="1" value={item.quantity} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, quantity: Number(event.target.value) } : current))} className="sf-input mt-2 w-full p-3 text-sm" /></label>
                  <label className="text-xs font-bold text-slate-600">Unit price<input type="number" min="0" value={item.unit_price} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, unit_price: Number(event.target.value) } : current))} className="sf-input mt-2 w-full p-3 text-sm" /></label>
                </div><div className="mt-3 grid gap-3 md:grid-cols-2"><label className="text-xs font-bold text-slate-600">Source<select value={item.source_type} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_type: event.target.value, source_id: event.target.value === "requested_service" ? estimateJob.appointment?.service?.id || "" : "", source_label: event.target.value === "requested_service" ? estimateJob.appointment?.service?.name || "Requested service" : "" } : current))} className="sf-input mt-2 w-full p-3 text-sm"><option value="requested_service">Customer-requested service</option><option value="inspection_finding">Initial inspection finding</option><option value="documented_requirement">Other documented requirement</option></select></label><label className="text-xs font-bold text-slate-600">Source description{item.source_type === "inspection_finding" ? <select value={item.source_id || ""} onChange={(event) => { const finding = estimateReport?.findings?.find((candidate: any) => candidate.id === event.target.value); setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_id: event.target.value, source_label: finding ? `${finding.component}: ${finding.result}` : "" } : current)); }} className="sf-input mt-2 w-full p-3 text-sm"><option value="">Select submitted finding</option>{estimateReport?.findings?.map((finding: any) => <option key={finding.id} value={finding.id}>{finding.component} · {finding.severity}</option>)}</select> : <input value={item.source_label} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_label: event.target.value } : current))} className="sf-input mt-2 w-full p-3 text-sm" placeholder="Describe the documented requirement" />}</label></div></div>)}
              </div>
              <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm md:grid-cols-3"><div><span className="text-slate-500">Labor</span><strong className="ml-2">₱{laborTotal.toLocaleString()}</strong></div><div><span className="text-slate-500">Parts</span><strong className="ml-2">₱{partsTotal.toLocaleString()}</strong></div><div><span className="text-slate-500">Total</span><strong className="ml-2 text-lg">₱{(laborTotal + partsTotal).toLocaleString()}</strong></div></div>
              {estimateJob.estimate?.revisions?.length > 0 && <div className="mt-4 text-xs text-slate-500">Previous decisions are preserved in estimate history. This revision requires a new customer decision.</div>}
              <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setEstimateJob(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold">Cancel</button><button type="button" disabled={estimateSaving} onClick={saveEstimate} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold">{estimateSaving ? "Sending..." : estimateJob.estimate ? "Send revised estimate" : "Send estimate"}</button></div>
            </div>
          </div>
        )}
      </main>
    </StaffFrame>
  );
}
