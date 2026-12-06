"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import { staffApi } from "@/lib/api";
import {
  currentEstimateItems,
  formatPeso,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

type EstimateDraftItem = {
  description: string;
  quantity: number;
  unit_price: number;
  item_type: "labor" | "part";
  catalog_service_id?: string;
  catalog_part_id?: string;
  source_type:
    | "requested_service"
    | "inspection_finding"
    | "documented_requirement";
  source_id?: string;
  source_label: string;
};

function createBlankItem(
  job: any,
  itemType: "labor" | "part",
  finding?: any,
): EstimateDraftItem {
  if (finding) {
    return {
      description: "",
      quantity: 1,
      unit_price: 0,
      item_type: itemType,
      catalog_service_id: itemType === "labor" ? "" : undefined,
      catalog_part_id: itemType === "part" ? "" : undefined,
      source_type: "inspection_finding",
      source_id: finding.id,
      source_label: `${finding.component}: ${finding.result}`,
    };
  }
  return {
    description: "",
    quantity: 1,
    unit_price: 0,
    item_type: itemType,
    catalog_service_id: itemType === "labor" ? "" : undefined,
    catalog_part_id: itemType === "part" ? "" : undefined,
    source_type: "requested_service",
    source_id: job?.appointment?.service?.id || "",
    source_label: job?.appointment?.service?.name || "Requested service",
  };
}

export default function CatalogEstimateBuilder({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [job, setJob] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [catalogServices, setCatalogServices] = useState<any[]>([]);
  const [catalogParts, setCatalogParts] = useState<any[]>([]);
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<EstimateDraftItem[]>([]);
  const [overlapConfirmed, setOverlapConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [workspace, activeServices, activeParts] = await Promise.all([
        staffApi.staffWorkspace(),
        staffApi.servicesActive(),
        staffApi.partsActive(),
      ]);
      const foundJob = (workspace.jobs || []).find((entry: any) => entry.id === jobId);
      if (!foundJob) {
        setError("Repair job not found.");
        setLoading(false);
        return;
      }
      setJob(foundJob);
      setCatalogServices(activeServices);
      setCatalogParts(activeParts);
      setDescription(
        foundJob.estimate?.description || `Estimate for ${foundJob.job_number}`,
      );
      const existingItems = currentEstimateItems(foundJob);
      setItems(
        existingItems.length
          ? existingItems.map((item: any) => ({
              description: item.description || "",
              quantity: Number(item.quantity || 1),
              unit_price: Number(item.unit_price || 0),
              item_type: item.item_type === "part" ? "part" : "labor",
              catalog_service_id: item.catalog_service_id || undefined,
              catalog_part_id: item.catalog_part_id || undefined,
              source_type: item.source_type || "documented_requirement",
              source_id: item.source_id || undefined,
              source_label: item.source_label || "Documented requirement",
            }))
          : [createBlankItem(foundJob, "labor")],
      );
      if (foundJob.inspection_report?.status === "submitted") {
        try {
          setReport(await staffApi.getInspectionReport(jobId));
        } catch {
          setReport(foundJob.inspection_report);
        }
      } else {
        setReport(foundJob.inspection_report || null);
      }
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Unable to load estimate workspace.",
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  const laborTotal = useMemo(
    () =>
      items
        .filter((item) => item.item_type === "labor")
        .reduce(
          (sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
          0,
        ),
    [items],
  );

  const partsTotal = useMemo(
    () =>
      items
        .filter((item) => item.item_type === "part")
        .reduce(
          (sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
          0,
        ),
    [items],
  );

  const oilChangeOverlap = useMemo(
    () =>
      items.some(
        (item) =>
          item.catalog_service_id && item.description === "Engine Oil Change",
      ) &&
      items.some(
        (item) =>
          item.catalog_service_id &&
          item.description === "Oil Filter Replacement",
      ),
    [items],
  );

  const addItem = (itemType: "labor" | "part", finding?: any) => {
    if (!job) return;
    setItems((current) => [...current, createBlankItem(job, itemType, finding)]);
  };

  const removeItem = (index: number) => {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const updateItem = (index: number, patch: Partial<EstimateDraftItem>) => {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleSave = async () => {
    if (!job || !items.length) return;
    if (!description.trim()) {
      setError("Enter a concise estimate summary before sending.");
      return;
    }
    if (items.some((item) => !item.catalog_service_id && !item.catalog_part_id)) {
      setError("Select an active catalog service or part for every estimate line.");
      return;
    }
    if (oilChangeOverlap && !overlapConfirmed) {
      setError(
        "Engine Oil Change and Oil Filter Replacement may overlap. Review both labor lines and explicitly confirm to continue.",
      );
      return;
    }
    if (items.some((item) => !item.source_label?.trim() || Number(item.quantity) < 1)) {
      setError("Complete each catalog item, quantity, and source before sending.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await staffApi.createEstimate(job.id, {
        description: description.trim(),
        labor_amount: 0,
        parts_amount: 0,
        items: items.map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          item_type: item.item_type,
          source_type: item.source_type,
          source_id: item.source_id || undefined,
          source_label: item.source_label.trim(),
          catalog_service_id: item.catalog_service_id || undefined,
          catalog_part_id: item.catalog_part_id || undefined,
        })),
      });
      router.push(`/advisor/repair-jobs/${job.id}`);
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to send estimate.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role="advisor" active="Estimates">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <Link href="/advisor/estimates" className="text-blue-600 hover:underline">
                ← Estimates
              </Link>
              {job && (
                <>
                  <span className="text-slate-300">/</span>
                  <Link
                    href={`/advisor/repair-jobs/${job.id}`}
                    className="text-blue-600 hover:underline"
                  >
                    {job.job_number} Hub
                  </Link>
                </>
              )}
            </div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              {job?.estimate ? "Revise catalog estimate" : "Prepare catalog estimate"}
            </h1>
            {job && (
              <p className="mt-1 text-sm text-slate-500">
                <span className="font-mono font-bold text-slate-700">
                  {job.job_number}
                </span>{" "}
                · {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model} (
                {job.vehicle?.plate_number}) ·{" "}
                {job.appointment?.customer?.user?.name || "Customer"}
              </p>
            )}
          </div>
          {job?.estimate && (
            <span className={statusBadgeClass(job.estimate.status)}>
              Current: {statusLabel(job.estimate.status)} · v
              {job.estimate.revisions?.length || 1}
            </span>
          )}
        </div>

        {loading ? (
          <div className="sf-card mt-8 p-8 text-sm text-slate-500">
            Loading catalog & inspection findings...
          </div>
        ) : !job ? (
          <div className="mt-8 rounded-xl border border-red-100 bg-red-50 p-6 text-sm text-red-700">
            {error || "Repair job not found."}
          </div>
        ) : (
          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
            <aside className="space-y-4">
              <section className="sf-card p-5">
                <div className="sf-kicker">Customer request</div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900">
                  {job.appointment?.service?.name || "Requested service"}
                </h2>
                <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">
                  {job.complaint || job.appointment?.notes || "No customer note recorded."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => addItem("labor")}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                  >
                    + Add labor for request
                  </button>
                  <button
                    type="button"
                    onClick={() => addItem("part")}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-300"
                  >
                    + Add part for request
                  </button>
                </div>
              </section>

              <section className="sf-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="sf-kicker">Initial inspection</div>
                    <h2 className="mt-1 text-base font-bold text-slate-900">
                      Submitted findings
                    </h2>
                  </div>
                  <span className={statusBadgeClass(report?.status || "draft")}>
                    {report?.status ? statusLabel(report.status) : "Pending"}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Findings are recommendations only until added to the estimate and approved by the customer.
                </p>

                {report?.findings?.length ? (
                  <div className="mt-4 space-y-3">
                    {report.findings.map((finding: any, idx: number) => {
                      const isSafety = ["high", "critical"].includes(finding.severity);
                      return (
                        <div
                          key={finding.id || idx}
                          className={`rounded-xl border p-3.5 text-xs ${
                            isSafety
                              ? "border-red-200 bg-red-50/50"
                              : "border-slate-200 bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <b className="text-sm text-slate-900">
                              {finding.component}
                            </b>
                            <span className={statusBadgeClass(finding.severity)}>
                              {finding.severity}
                              {isSafety ? " · Safety" : ""}
                            </span>
                          </div>
                          <p className="mt-1.5 text-slate-700">{finding.description}</p>
                          <div className="mt-1.5 text-slate-600">
                            <b>Result:</b> {finding.result}
                          </div>
                          <div className="mt-1 text-slate-600">
                            <b>Recommendation:</b> {finding.recommendation}
                          </div>
                          {report.status === "submitted" && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => addItem("labor", finding)}
                                className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-blue-700 shadow-xs ring-1 ring-blue-200 hover:bg-blue-50"
                              >
                                + Link labor
                              </button>
                              <button
                                type="button"
                                onClick={() => addItem("part", finding)}
                                className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-xs ring-1 ring-slate-200 hover:bg-slate-50"
                              >
                                + Link part
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    No submitted initial inspection findings yet.
                  </div>
                )}
              </section>
            </aside>

            <section className="sf-card flex flex-col p-5 lg:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="sf-kicker">Catalog-backed estimate builder</div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    Proposed repairs & parts
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Prices are locked to the Admin catalog. Manual price overrides and discounts are disabled.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => addItem("labor")}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                  >
                    + Add labor
                  </button>
                  <button
                    type="button"
                    onClick={() => addItem("part")}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
                  >
                    + Add part
                  </button>
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              {oilChangeOverlap && (
                <label className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <input
                    type="checkbox"
                    checked={overlapConfirmed}
                    onChange={(event) => setOverlapConfirmed(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-amber-600"
                  />
                  <span>
                    <b className="block text-sm">Confirm overlapping labor lines</b>
                    Engine Oil Change and Oil Filter Replacement are both selected. Confirm both should remain on this estimate.
                  </span>
                </label>
              )}

              <label className="mt-4 block text-xs font-bold text-slate-600">
                Estimate summary for customer
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className="sf-input mt-1.5 min-h-20 w-full p-3 text-sm font-normal"
                  placeholder="Summarize the proposed repairs and recommendations..."
                />
              </label>

              <div className="mt-5 space-y-4">
                {items.map((item, index) => {
                  const catalogList =
                    item.item_type === "labor" ? catalogServices : catalogParts;
                  const lineTotal =
                    Number(item.quantity || 0) * Number(item.unit_price || 0);
                  return (
                    <div
                      key={index}
                      className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              item.item_type === "labor"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {item.item_type === "labor" ? "Catalog Labor" : "Catalog Part"}
                          </span>
                          <span className="text-xs font-semibold text-slate-400">
                            Line #{index + 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="sf-money text-sm font-bold text-slate-900">
                            {formatPeso(lineTotal)}
                          </span>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              className="text-xs font-bold text-red-600 hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_100px_140px]">
                        <label className="text-xs font-bold text-slate-600">
                          {item.item_type === "labor"
                            ? "Catalog labor service"
                            : "Catalog part"}
                          <select
                            value={
                              item.item_type === "labor"
                                ? item.catalog_service_id || ""
                                : item.catalog_part_id || ""
                            }
                            onChange={(event) => {
                              const selected = catalogList.find(
                                (entry: any) => entry.id === event.target.value,
                              );
                              updateItem(index, {
                                description: selected?.name || "",
                                unit_price: Number(
                                  selected?.labor_price || selected?.unit_price || 0,
                                ),
                                catalog_service_id:
                                  item.item_type === "labor"
                                    ? event.target.value
                                    : undefined,
                                catalog_part_id:
                                  item.item_type === "part"
                                    ? event.target.value
                                    : undefined,
                              });
                            }}
                            className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          >
                            <option value="">
                              Choose an active{" "}
                              {item.item_type === "labor" ? "service" : "part"}
                            </option>
                            {catalogList.map((entry: any) => (
                              <option key={entry.id} value={entry.id}>
                                {entry.name} ·{" "}
                                {formatPeso(entry.labor_price || entry.unit_price || 0)}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="text-xs font-bold text-slate-600">
                          Qty
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={item.quantity}
                            onChange={(event) =>
                              updateItem(index, {
                                quantity: Math.max(1, Number(event.target.value || 1)),
                              })
                            }
                            className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          />
                        </label>

                        <label className="text-xs font-bold text-slate-600">
                          Catalog price (fixed)
                          <input
                            type="text"
                            readOnly
                            value={formatPeso(item.unit_price)}
                            className="sf-input sf-money mt-1.5 w-full bg-slate-100 p-2.5 text-sm font-semibold text-slate-600"
                          />
                        </label>
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <label className="text-xs font-bold text-slate-600">
                          Linked source
                          <select
                            value={item.source_type}
                            onChange={(event) => {
                              const nextType = event.target.value as EstimateDraftItem["source_type"];
                              updateItem(index, {
                                source_type: nextType,
                                source_id:
                                  nextType === "requested_service"
                                    ? job.appointment?.service?.id || ""
                                    : "",
                                source_label:
                                  nextType === "requested_service"
                                    ? job.appointment?.service?.name || "Requested service"
                                    : "",
                              });
                            }}
                            className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          >
                            <option value="requested_service">
                              Customer-requested service
                            </option>
                            <option value="inspection_finding">
                              Initial inspection finding
                            </option>
                            <option value="documented_requirement">
                              Other documented requirement
                            </option>
                          </select>
                        </label>

                        <label className="text-xs font-bold text-slate-600">
                          Source detail
                          {item.source_type === "inspection_finding" ? (
                            <select
                              value={item.source_id || ""}
                              onChange={(event) => {
                                const finding = report?.findings?.find(
                                  (candidate: any) => candidate.id === event.target.value,
                                );
                                updateItem(index, {
                                  source_id: event.target.value,
                                  source_label: finding
                                    ? `${finding.component}: ${finding.result}`
                                    : "",
                                });
                              }}
                              className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                            >
                              <option value="">Select submitted finding</option>
                              {(report?.findings || []).map((finding: any) => (
                                <option key={finding.id} value={finding.id}>
                                  {finding.component} · {finding.severity}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={item.source_label}
                              onChange={(event) =>
                                updateItem(index, { source_label: event.target.value })
                              }
                              className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                              placeholder="Describe documented requirement"
                            />
                          )}
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
                <div className="grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <span className="text-xs font-bold uppercase text-slate-500">
                      Labor subtotal
                    </span>
                    <div className="sf-money mt-0.5 text-base font-bold text-slate-900">
                      {formatPeso(laborTotal)}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase text-slate-500">
                      Parts subtotal
                    </span>
                    <div className="sf-money mt-0.5 text-base font-bold text-slate-900">
                      {formatPeso(partsTotal)}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase text-blue-700">
                      Estimate total
                    </span>
                    <div className="sf-money mt-0.5 text-xl font-extrabold text-blue-700">
                      {formatPeso(laborTotal + partsTotal)}
                    </div>
                  </div>
                </div>
                {job.estimate?.revisions?.length > 0 && (
                  <p className="mt-3 border-t border-blue-200/70 pt-2.5 text-xs text-blue-900">
                    Previous revisions and customer decisions are preserved in history. Sending this creates a new revision requiring fresh customer approval.
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
                <Link
                  href={`/advisor/repair-jobs/${job.id}`}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </Link>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {saving
                    ? "Sending to customer..."
                    : job.estimate
                      ? "Send revised estimate →"
                      : "Send estimate to customer →"}
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
    </StaffFrame>
  );
}
