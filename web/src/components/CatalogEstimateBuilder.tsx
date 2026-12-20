"use client";

import InspectionPhotos from "./InspectionPhotos";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type InspectionFinding,
  type InspectionReport,
  type Money,
  type Part,
  type RepairJob,
  type Service,
  type ServiceCategory,
} from "@/lib/types";
import {
  currentEstimateItems,
  currentEstimateRevision,
  formatPeso,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

type CatalogEntry = {
  id: string;
  name: string;
  description?: string | null;
  labor_price?: Money;
  unit_price?: Money;
  part_number?: string | null;
  category?: ServiceCategory | null;
  estimated_duration_minutes?: number;
};

import {
  readDraft,
  saveDraft,
  forgetDraft,
  type EstimateDraftItem,
} from "@/lib/estimateDraft";
import { readyEstimate } from "@/lib/advisor";
let draftKeySeq = 1;
const nextDraftKey = () => `draft-${draftKeySeq++}`;

function createBlankItem(
  job: RepairJob | null,
  itemType: "labor" | "part",
  finding?: InspectionFinding,
): EstimateDraftItem {
  if (finding) {
    return {
      key: nextDraftKey(),
      description: "",
      quantity: 1,
      unit_price: 0,
      item_type: itemType,
      catalog_service_id: itemType === "labor" ? "" : undefined,
      catalog_part_id: itemType === "part" ? "" : undefined,
      source_type: "inspection_finding",
      source_id: finding.id,
      source_label: `${finding.component}: ${finding.result || finding.description.slice(0, 120)}`,
    };
  }
  return {
    key: nextDraftKey(),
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

function sourcePrefix(type: EstimateDraftItem["source_type"]): string {
  if (type === "requested_service") return "Customer request";
  if (type === "inspection_finding") return "Inspection finding";
  return "Documented requirement";
}

function isSourceIncomplete(item: EstimateDraftItem): boolean {
  if (!item.source_label.trim()) return true;
  if (item.source_type === "inspection_finding" && !item.source_id) return true;
  return false;
}

export default function CatalogEstimateBuilder({
  jobId,
  role = "advisor",
}: {
  jobId: string;
  role?: "admin" | "advisor";
}) {
  const basePath = role === "admin" ? "/admin" : "/advisor";
  const estimatesHref =
    role === "admin" ? "/admin/operations" : "/advisor/estimates";
  const estimatesLabel = role === "admin" ? "Live operations" : "Estimates";
  const frameActive = role === "admin" ? "Live operations" : "Estimates";
  const router = useRouter();
  const [job, setJob] = useState<RepairJob | null>(null);
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [catalogServices, setCatalogServices] = useState<Service[]>([]);
  const [catalogParts, setCatalogParts] = useState<Part[]>([]);
  const [draftNotice, showDraft] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<EstimateDraftItem[]>([]);
  const [editingSourceKeys, setEditingSourceKeys] = useState<
    Record<string, boolean>
  >({});
  const [overlapConfirmed, setOverlapConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [jobs, activeServices, activeParts] = await Promise.all([
        staffApi.repairJobs(jobId),
        staffApi.servicesActive(),
        staffApi.partsActive(),
      ]);
      const foundJob = jobs.find((entry) => entry.id === jobId);
      if (!foundJob) {
        setError("Repair job not found.");
        setLoading(false);
        return;
      }
      setJob(foundJob);
      setCatalogServices(activeServices);
      setCatalogParts(activeParts);
      const isSupplemental =
        ["in_progress", "on_hold"].includes(foundJob.status) &&
        Boolean(foundJob.estimate);
      setDescription(
        isSupplemental
          ? `New Proposed Findings — ${foundJob.job_number}`
          : foundJob.estimate?.description ||
              `Estimate for ${foundJob.job_number}`,
      );
      const existingItems = isSupplemental
        ? []
        : currentEstimateItems(foundJob);
      setItems(
        existingItems.length
          ? existingItems.map((item) => {
              const normalizedSource: EstimateDraftItem["source_type"] =
                item.source_type === "requested_service" ||
                item.source_type === "inspection_finding"
                  ? item.source_type
                  : "documented_requirement";
              return {
                key: item.id || nextDraftKey(),
                description: item.description || "",
                quantity: Number(item.quantity || 1),
                unit_price: Number(item.unit_price || 0),
                item_type: item.item_type === "part" ? "part" : "labor",
                catalog_service_id: item.catalog_service_id || undefined,
                catalog_part_id: item.catalog_part_id || undefined,
                source_type: normalizedSource,
                source_id: item.source_id || undefined,
                source_label: item.source_label || "Documented requirement",
              };
            })
          : [createBlankItem(foundJob, "labor")],
      );
      const draft = role === "advisor" ? readDraft(foundJob) : null;
      if (draft) {
        setDescription(draft.description);
        setItems(draft.items.map((item) => ({ ...item, key: nextDraftKey() })));
        showDraft(
          "Draft restored from this tab. Review prices before sending.",
        );
      }
      if (foundJob.inspection_report?.status === "submitted") {
        try {
          setReport(await staffApi.getInspectionReport(jobId));
        } catch {
          setReport(foundJob.inspection_report);
        }
      } else {
        setReport(foundJob.inspection_report || null);
      }
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load estimate workspace."));
    } finally {
      setLoading(false);
    }
  }, [jobId, role]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const laborItems = useMemo(
    () => items.filter((item) => item.item_type === "labor"),
    [items],
  );
  const partItems = useMemo(
    () => items.filter((item) => item.item_type === "part"),
    [items],
  );

  const laborTotal = useMemo(
    () =>
      laborItems.reduce(
        (sum, item) =>
          sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
        0,
      ),
    [laborItems],
  );

  const partsTotal = useMemo(
    () =>
      partItems.reduce(
        (sum, item) =>
          sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
        0,
      ),
    [partItems],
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

  const [picker, setPicker] = useState<{
    itemType: "labor" | "part";
    finding?: InspectionFinding;
  } | null>(null);

  const inspectionSubmitted = job?.inspection_report?.status === "submitted";
  const latestRevision = currentEstimateRevision(job);
  const mechanicProposalNote = useMemo(() => {
    const notes = job?.notes || [];
    const lastRevTime = latestRevision?.created_at
      ? new Date(latestRevision.created_at).getTime()
      : 0;
    return (
      [...notes]
        .reverse()
        .find(
          (n) =>
            n.note?.startsWith("[MECHANIC_PROPOSAL]") &&
            new Date(n.created_at).getTime() > lastRevTime,
        ) || null
    );
  }, [job?.notes, latestRevision]);
  const reviewed =
    job?.additional_findings?.filter(
      (f) => f.mine && f.status === "under_review",
    ) ?? [];
  const finding = reviewed[0];
  const [links, setLinks] = useState<Record<string, string>>({});
  const linked = (item: EstimateDraftItem) => links[item.key] || finding?.id;
  const isEditable =
    inspectionSubmitted &&
    (job?.status === "inspection" ||
      (Boolean(finding) && job?.estimate?.status !== "sent") ||
      (job?.status === "on_hold" && Boolean(mechanicProposalNote)));

  const addItem = (itemType: "labor" | "part", finding?: InspectionFinding) => {
    if (!job || !isEditable) return;
    setPicker({ itemType, finding });
  };

  const addPickedItems = (picked: EstimateDraftItem[]) => {
    if (!picked.length) return;
    setItems((current) => {
      const hasOnlyEmptyPlaceholder =
        current.length === 1 &&
        !current[0].catalog_service_id &&
        !current[0].catalog_part_id &&
        !current[0].description;
      return hasOnlyEmptyPlaceholder ? picked : [...current, ...picked];
    });
    setPicker(null);
  };

  const removeItem = (key: string) => {
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const updateItem = (key: string, patch: Partial<EstimateDraftItem>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  };

  const toggleSourceEditor = (key: string) => {
    setEditingSourceKeys((current) => ({ ...current, [key]: !current[key] }));
  };

  const handleSave = async () => {
    if (!isEditable) {
      setError(
        "Estimates can only be sent or revised while the repair job is in Inspection.",
      );
      return;
    }
    if (!job || !items.length) {
      setError(
        "Add at least one catalog labor service or part before sending.",
      );
      return;
    }
    if (!description.trim()) {
      setError("Enter a concise estimate summary before sending.");
      return;
    }
    if (
      items.some((item) => !item.catalog_service_id && !item.catalog_part_id)
    ) {
      setError("Select an active catalog service or part for every line.");
      return;
    }
    if (oilChangeOverlap && !overlapConfirmed) {
      setError(
        "Engine Oil Change and Oil Filter Replacement may overlap. Confirm both should remain before sending.",
      );
      return;
    }
    if (
      items.some(
        (item) => isSourceIncomplete(item) || Number(item.quantity) < 1,
      )
    ) {
      setError("Complete each item quantity and linked source before sending.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await staffApi.createEstimate(job.id, {
        finding_ids: finding ? [...new Set(items.map(linked))] : undefined,
        description: description.trim(),
        labor_amount: 0,
        parts_amount: 0,
        items: items.map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          item_type: item.item_type,
          source_type: finding ? "documented_requirement" : item.source_type,
          source_id: finding ? linked(item) : item.source_id || undefined,
          source_label: finding ? finding.title : item.source_label.trim(),
          catalog_service_id: item.catalog_service_id || undefined,
          catalog_part_id: item.catalog_part_id || undefined,
        })),
      });
      forgetDraft(job);
      router.push(`${basePath}/repair-jobs/${job.id}`);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to send estimate."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role={role} active={frameActive}>
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <Link
                href={estimatesHref}
                className="text-blue-600 hover:underline"
              >
                {estimatesLabel}
              </Link>
              {job && (
                <>
                  <span className="text-slate-300">/</span>
                  <Link
                    href={`${basePath}/repair-jobs/${job.id}`}
                    className="text-blue-600 hover:underline"
                  >
                    {job.job_number} Hub
                  </Link>
                </>
              )}
            </div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              {job && !isEditable
                ? "View catalog estimate"
                : job?.estimate
                  ? "Revise catalog estimate"
                  : "Prepare catalog estimate"}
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
          <div className="flex flex-wrap items-center gap-2">
            {job && (
              <button
                type="button"
                onClick={() => window.print()}
                className="sf-no-print rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
              >
                Print Estimate
              </button>
            )}
            {job?.estimate && (
              <span className={statusBadgeClass(job.estimate.status)}>
                Current: {statusLabel(job.estimate.status)} · v
                {job.estimate.revisions?.length || 1}
              </span>
            )}
          </div>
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
          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(310px,0.8fr)_minmax(0,1.45fr)]">
            <aside className="space-y-4">
              <section className="sf-card p-5">
                <div className="sf-kicker">Customer request</div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900">
                  {job.appointment?.service?.name || "Requested service"}
                </h2>
                <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">
                  {job.complaint ||
                    job.appointment?.notes ||
                    "No customer note recorded."}
                </p>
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
                  Add findings to the quote below. Findings stay recommendations
                  until approved by the customer.
                </p>

                {report?.findings?.length ? (
                  <div className="mt-4 space-y-3">
                    {report.findings.map((finding, idx: number) => {
                      const isSafety = ["high", "critical"].includes(
                        finding.severity,
                      );
                      const linkedCount = items.filter(
                        (item) =>
                          item.source_type === "inspection_finding" &&
                          item.source_id === finding.id,
                      ).length;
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
                            <span
                              className={statusBadgeClass(finding.severity)}
                            >
                              {finding.severity}
                              {isSafety ? " Safety" : ""}
                            </span>
                          </div>
                          <p className="mt-1.5 text-slate-700">
                            {finding.description}
                          </p>
                          <InspectionPhotos photos={finding.photos} />
                          {finding.result && <p>Result · {finding.result}</p>}
                          <div className="mt-1 text-slate-600">
                            <b>Recommendation:</b> {finding.recommendation}
                          </div>
                          {report.status === "submitted" && isEditable && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => addItem("labor", finding)}
                                  className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-blue-700 shadow-2xs ring-1 ring-blue-200 hover:bg-blue-50"
                                >
                                  + Quote labor
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addItem("part", finding)}
                                  className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-50"
                                >
                                  + Quote part
                                </button>
                              </div>
                              {linkedCount > 0 && (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-emerald-800">
                                  ✓ Quoted ({linkedCount})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    {report?.no_issue_note
                      ? "No issue found · " + report.no_issue_note
                      : "No submitted initial inspection findings yet."}
                  </div>
                )}
              </section>
            </aside>

            <section className="sf-card flex flex-col space-y-6 p-5 lg:p-6">
              <div className="border-b border-slate-100 pb-4">
                <div className="sf-kicker">Catalog-backed quote</div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  {(finding || job.status === "on_hold") && job.estimate
                    ? `New proposed findings (Statement #${(job.estimate.revisions?.length || 1) + 1})`
                    : "Build customer estimate"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {(finding || job.status === "on_hold") && job.estimate
                    ? "Add only the newly proposed labor and parts from the mechanic proposal. Statement #1 decisions remain untouched."
                    : "Catalog prices are fixed by Admin. Select labor and parts below, then send to the customer."}
                </p>
              </div>

              {finding && (
                <div className="space-y-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">
                  <strong>Group additional findings</strong>
                  {reviewed.map((f) => (
                    <p key={f.id}>
                      #{f.number} {f.title} / {f.severity} / +{f.minutes} min
                      <br />
                      {f.description} &middot; {f.recommendation}
                    </p>
                  ))}
                  <p>
                    Assign each line to a finding. Only linked findings and
                    their photos go to the customer. Unlinked findings stay
                    under review.
                  </p>
                  {items.map((item, i) => (
                    <label key={item.key} className="block">
                      {item.description || "Item " + (i + 1)}
                      <select
                        className="mt-1 block w-full rounded-lg border bg-white p-2"
                        value={linked(item)}
                        onChange={(e) =>
                          setLinks({ ...links, [item.key]: e.target.value })
                        }
                      >
                        {reviewed.map((f) => (
                          <option key={f.id} value={f.id}>
                            #{f.number} {f.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {mechanicProposalNote && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
                  <div className="font-bold text-sm">
                    Mechanic Additional-Work Proposal
                  </div>
                  <p className="mt-1">
                    {mechanicProposalNote.note
                      .replace("[MECHANIC_PROPOSAL]", "")
                      .trim()}
                  </p>
                </div>
              )}

              {!isEditable && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <div className="font-bold text-sm">
                    {job.status === "inspection" && !inspectionSubmitted
                      ? "Inspection report required first"
                      : job.status === "on_hold" && !mechanicProposalNote
                        ? "Mechanic proposal required to revise"
                        : "Read-only estimate"}
                  </div>
                  <p className="mt-1">
                    {job.status === "inspection" && !inspectionSubmitted ? (
                      <>
                        An assigned <b>Vehicle Inspector</b> must submit
                        inspection findings and recommendations before an
                        estimate can be prepared or sent.
                      </>
                    ) : job.status === "on_hold" && !mechanicProposalNote ? (
                      <>
                        Estimate revisions while <b>On Hold</b> are locked until
                        the assigned mechanic submits an additional-work or
                        delay proposal.
                      </>
                    ) : (
                      <>
                        This repair job is currently{" "}
                        <b>{statusLabel(job.status)}</b>. Estimates can only be
                        prepared while in <b>Inspection</b>, or revised while{" "}
                        <b>On Hold</b> after a mechanic proposal.
                      </>
                    )}
                  </p>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              {oilChangeOverlap && (
                <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <input
                    type="checkbox"
                    checked={overlapConfirmed}
                    onChange={(event) =>
                      setOverlapConfirmed(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 accent-amber-600"
                  />
                  <span>
                    <b className="block text-sm">
                      Confirm overlapping labor lines
                    </b>
                    Engine Oil Change and Oil Filter Replacement are both
                    selected. Confirm both should remain on this estimate.
                  </span>
                </label>
              )}

              <fieldset disabled={!isEditable} className="space-y-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          Catalog labor services ({laborItems.length})
                        </h3>
                        {laborItems.length > 3 && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                            Scroll for all {laborItems.length}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Labor subtotal:{" "}
                        <b className="sf-money text-slate-800">
                          {formatPeso(laborTotal)}
                        </b>
                      </p>
                    </div>
                    {isEditable && (
                      <button
                        type="button"
                        onClick={() => addItem("labor")}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        + Add labor
                      </button>
                    )}
                  </div>

                  {laborItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      No labor services added yet. Click <b>+ Add labor</b> or
                      quote a finding from the left.
                    </div>
                  ) : (
                    <div className="max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
                      {laborItems.map((item) => (
                        <EstimateLineRow
                          key={item.key}
                          item={item}
                          catalogList={catalogServices}
                          findings={report?.findings || []}
                          requestedServiceId={
                            job.appointment?.service?.id || ""
                          }
                          requestedServiceName={
                            job.appointment?.service?.name ||
                            "Requested service"
                          }
                          canRemove={items.length > 1}
                          isEditingSource={
                            Boolean(editingSourceKeys[item.key]) ||
                            isSourceIncomplete(item)
                          }
                          onToggleSource={() => toggleSourceEditor(item.key)}
                          onUpdate={(patch) => updateItem(item.key, patch)}
                          onRemove={() => removeItem(item.key)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          Catalog parts ({partItems.length})
                        </h3>
                        {partItems.length > 3 && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                            Scroll for all {partItems.length}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Parts subtotal:{" "}
                        <b className="sf-money text-slate-800">
                          {formatPeso(partsTotal)}
                        </b>
                      </p>
                    </div>
                    {isEditable && (
                      <button
                        type="button"
                        onClick={() => addItem("part")}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                      >
                        + Add part
                      </button>
                    )}
                  </div>

                  {partItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      No parts added yet — click <b>+ Add part</b> if
                      replacement parts are needed.
                    </div>
                  ) : (
                    <div className="max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
                      {partItems.map((item) => (
                        <EstimateLineRow
                          key={item.key}
                          item={item}
                          catalogList={catalogParts}
                          findings={report?.findings || []}
                          requestedServiceId={
                            job.appointment?.service?.id || ""
                          }
                          requestedServiceName={
                            job.appointment?.service?.name ||
                            "Requested service"
                          }
                          canRemove={items.length > 1}
                          isEditingSource={
                            Boolean(editingSourceKeys[item.key]) ||
                            isSourceIncomplete(item)
                          }
                          onToggleSource={() => toggleSourceEditor(item.key)}
                          onUpdate={(patch) => updateItem(item.key, patch)}
                          onRemove={() => removeItem(item.key)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <label className="block border-t border-slate-100 pt-4 text-xs font-bold text-slate-600">
                  Summary note for customer
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                    placeholder="Briefly summarize the proposed repairs..."
                  />
                </label>

                <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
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
                  {(job.estimate?.revisions?.length ?? 0) > 0 && (
                    <p className="mt-3 border-t border-blue-200/70 pt-2.5 text-xs text-blue-900">
                      Previous revisions and decisions stay in history. Sending
                      creates a new revision requiring fresh customer approval.
                    </p>
                  )}
                </div>
              </fieldset>

              {role === "advisor" && readyEstimate(job) && (
                <div className="sf-no-print flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 px-4 py-2.5 font-bold text-blue-700"
                    disabled={saving}
                    onClick={() => {
                      try {
                        saveDraft(job, description, items);
                        showDraft(
                          "Draft saved in this tab. Sign out or close this tab to clear it.",
                        );
                      } catch {
                        setError(
                          "Could not save the draft in this tab. Keep this page open.",
                        );
                      }
                    }}
                  >
                    Save draft
                  </button>
                  <span role="status">
                    {draftNotice ||
                      "Drafts stay in this tab and are never sent to customers."}
                  </span>
                  {draftNotice && (
                    <button
                      type="button"
                      className="font-bold"
                      onClick={() => {
                        forgetDraft(job);
                        showDraft("");
                      }}
                    >
                      Remove saved copy
                    </button>
                  )}
                </div>
              )}
              <div className="sf-no-print flex flex-wrap items-center justify-end gap-2">
                <Link
                  href={`${basePath}/repair-jobs/${job.id}`}
                  className={
                    isEditable
                      ? "rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      : "sf-primary rounded-lg px-5 py-2.5 text-xs font-bold"
                  }
                >
                  {isEditable ? "Cancel" : "Back to Job Hub →"}
                </Link>
                {isEditable && (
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
                )}
              </div>
            </section>
          </div>
        )}
      </main>
      {picker && job && (
        <CatalogPickerModal
          itemType={picker.itemType}
          initialFinding={picker.finding}
          catalogList={
            picker.itemType === "labor" ? catalogServices : catalogParts
          }
          findings={report?.findings || []}
          requestedServiceId={job.appointment?.service?.id || ""}
          requestedServiceName={
            job.appointment?.service?.name || "Requested service"
          }
          onClose={() => setPicker(null)}
          onAdd={addPickedItems}
        />
      )}
    </StaffFrame>
  );
}

function CatalogPickerModal({
  itemType,
  initialFinding,
  catalogList,
  findings,
  requestedServiceId,
  requestedServiceName,
  onClose,
  onAdd,
}: {
  itemType: "labor" | "part";
  initialFinding?: InspectionFinding;
  catalogList: CatalogEntry[];
  findings: InspectionFinding[];
  requestedServiceId: string;
  requestedServiceName: string;
  onClose: () => void;
  onAdd: (items: EstimateDraftItem[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [sourceType, setSourceType] = useState<
    EstimateDraftItem["source_type"]
  >(initialFinding ? "inspection_finding" : "requested_service");
  const [sourceId, setSourceId] = useState<string>(
    initialFinding ? initialFinding.id || "" : requestedServiceId,
  );
  const [sourceLabel, setSourceLabel] = useState<string>(
    initialFinding
      ? `${initialFinding.component}: ${initialFinding.result}`
      : requestedServiceName,
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalogList;
    return catalogList.filter((entry) =>
      `${entry.name || ""} ${entry.description || ""} ${entry.part_number || ""} ${entry.category?.name || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [catalogList, search]);

  const selectedEntries = useMemo(
    () => catalogList.filter((entry) => (selectedQty[entry.id] || 0) > 0),
    [catalogList, selectedQty],
  );

  const toggleEntry = (id: string) => {
    setSelectedQty((current) => {
      if (current[id]) {
        const next = { ...current };
        delete next[id];
        return next;
      }
      return { ...current, [id]: 1 };
    });
  };

  const handleConfirm = () => {
    if (!selectedEntries.length) return;
    const draftItems: EstimateDraftItem[] = selectedEntries.map((entry) => ({
      key: nextDraftKey(),
      description: entry.name || "",
      quantity: Math.max(1, Number(selectedQty[entry.id] || 1)),
      unit_price: Number(entry.labor_price ?? entry.unit_price ?? 0),
      item_type: itemType,
      catalog_service_id: itemType === "labor" ? entry.id : undefined,
      catalog_part_id: itemType === "part" ? entry.id : undefined,
      source_type: sourceType,
      source_id: sourceType === "documented_requirement" ? undefined : sourceId,
      source_label: sourceLabel.trim() || requestedServiceName,
    }));
    onAdd(draftItems);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5">
          <div>
            <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-700">
              {itemType === "labor" ? "Catalog labor" : "Catalog parts"}
            </span>
            <h2 className="mt-2 text-lg font-bold text-slate-900">
              Add {itemType === "labor" ? "labor services" : "parts"} to
              estimate
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xl text-slate-400 hover:text-slate-600"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-600">
              Search {itemType === "labor" ? "services" : "parts"}
              <input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  itemType === "labor"
                    ? "Search by service or category..."
                    : "Search by part name or SKU..."
                }
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              />
            </label>
            <label className="text-xs font-bold text-slate-600">
              Link items to source
              <select
                value={sourceType}
                onChange={(event) => {
                  const nextType = event.target
                    .value as EstimateDraftItem["source_type"];
                  setSourceType(nextType);
                  if (nextType === "requested_service") {
                    setSourceId(requestedServiceId);
                    setSourceLabel(requestedServiceName);
                  } else if (nextType === "inspection_finding") {
                    const first = findings[0];
                    setSourceId(first?.id || "");
                    setSourceLabel(
                      first ? `${first.component}: ${first.result}` : "",
                    );
                  } else {
                    setSourceId("");
                    setSourceLabel("");
                  }
                }}
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              >
                <option value="requested_service">Customer request</option>
                {findings.length > 0 && (
                  <option value="inspection_finding">Inspection finding</option>
                )}
                <option value="documented_requirement">
                  Documented requirement
                </option>
              </select>
            </label>
          </div>

          {sourceType === "inspection_finding" && findings.length > 0 && (
            <label className="block text-xs font-bold text-slate-600">
              Inspection finding
              <select
                value={sourceId}
                onChange={(event) => {
                  const found = findings.find(
                    (f) => f.id === event.target.value,
                  );
                  setSourceId(event.target.value);
                  setSourceLabel(
                    found ? `${found.component}: ${found.result}` : "",
                  );
                }}
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              >
                {findings.map((finding) => (
                  <option key={finding.id} value={finding.id}>
                    {finding.component}:{" "}
                    {finding.result || finding.description.slice(0, 120)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {sourceType === "documented_requirement" && (
            <label className="block text-xs font-bold text-slate-600">
              Requirement note
              <input
                value={sourceLabel}
                onChange={(event) => setSourceLabel(event.target.value)}
                placeholder="e.g., Manufacturer mileage interval"
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              />
            </label>
          )}

          <div className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No active {itemType === "labor" ? "services" : "parts"} match
                &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filtered.map((entry) => {
                const qty = selectedQty[entry.id] || 0;
                const checked = qty > 0;
                const price = Number(
                  entry.labor_price ?? entry.unit_price ?? 0,
                );
                return (
                  <div
                    key={entry.id}
                    onClick={() => toggleEntry(entry.id)}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-xs transition-colors ${
                      checked ? "bg-blue-50/80" : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {}}
                        className="h-4 w-4 shrink-0 accent-blue-600"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900">
                          {entry.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {itemType === "labor"
                            ? `${entry.category?.name || "Service"} · ${entry.estimated_duration_minutes || 0} min`
                            : entry.part_number
                              ? `SKU: ${entry.part_number}`
                              : entry.description || "Catalog part"}
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-3"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {checked && (
                        <label className="flex items-center gap-1 text-[11px] font-bold text-slate-600">
                          Qty
                          <input
                            type="number"
                            min={1}
                            value={qty}
                            onChange={(event) =>
                              setSelectedQty((current) => ({
                                ...current,
                                [entry.id]: Math.max(
                                  1,
                                  Number(event.target.value) || 1,
                                ),
                              }))
                            }
                            className="sf-input w-16 p-1.5 text-center text-xs"
                          />
                        </label>
                      )}
                      <span className="sf-money min-w-[72px] text-right font-bold text-slate-800">
                        {formatPeso(price)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <span className="text-xs font-semibold text-slate-500">
            {selectedEntries.length} selected
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={handleConfirm}
              className="sf-primary rounded-lg px-4 py-2 text-xs font-bold disabled:opacity-40"
            >
              Add{" "}
              {selectedEntries.length > 0 ? `(${selectedEntries.length})` : ""}{" "}
              to estimate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EstimateLineRow({
  item,
  catalogList,
  findings,
  requestedServiceId,
  requestedServiceName,
  canRemove,
  isEditingSource,
  onToggleSource,
  onUpdate,
  onRemove,
}: {
  item: EstimateDraftItem;
  catalogList: CatalogEntry[];
  findings: InspectionFinding[];
  requestedServiceId: string;
  requestedServiceName: string;
  canRemove: boolean;
  isEditingSource: boolean;
  onToggleSource: () => void;
  onUpdate: (patch: Partial<EstimateDraftItem>) => void;
  onRemove: () => void;
}) {
  const lineTotal = Number(item.quantity || 0) * Number(item.unit_price || 0);
  const incomplete = isSourceIncomplete(item);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_84px_auto] md:items-center">
        <select
          aria-label={
            item.item_type === "labor"
              ? "Select catalog labor service"
              : "Select catalog part"
          }
          value={
            item.item_type === "labor"
              ? item.catalog_service_id || ""
              : item.catalog_part_id || ""
          }
          onChange={(event) => {
            const selected = catalogList.find(
              (entry) => entry.id === event.target.value,
            );
            onUpdate({
              description: selected?.name || "",
              unit_price: Number(
                selected?.labor_price || selected?.unit_price || 0,
              ),
              catalog_service_id:
                item.item_type === "labor" ? event.target.value : undefined,
              catalog_part_id:
                item.item_type === "part" ? event.target.value : undefined,
            });
          }}
          className="sf-input w-full p-2.5 text-sm"
        >
          <option value="">
            Choose an active {item.item_type === "labor" ? "service" : "part"}
            ...
          </option>
          {catalogList.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name} ·{" "}
              {formatPeso(entry.labor_price || entry.unit_price || 0)}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
          <span>Qty</span>
          <input
            type="number"
            min="1"
            step="1"
            value={item.quantity}
            onChange={(event) =>
              onUpdate({
                quantity: Math.max(1, Number(event.target.value || 1)),
              })
            }
            className="sf-input w-full p-2 text-center text-sm font-bold text-slate-900"
          />
        </label>

        <div className="flex items-center justify-between gap-3 md:justify-end">
          <div className="text-right">
            <div className="sf-money text-sm font-extrabold text-slate-900">
              {formatPeso(lineTotal)}
            </div>
            <div className="sf-money text-xs font-semibold text-slate-500">
              {formatPeso(item.unit_price)} fixed
            </div>
          </div>
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="rounded-md px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              incomplete
                ? "bg-amber-100 text-amber-800"
                : "bg-blue-50 text-blue-700"
            }`}
          >
            {incomplete
              ? "Select linked reason"
              : `${sourcePrefix(item.source_type)}: ${item.source_label}`}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleSource}
          className="text-xs font-bold text-slate-600 hover:text-blue-600"
        >
          {isEditingSource ? "Done" : "Change reason"}
        </button>
      </div>

      {isEditingSource && (
        <div className="mt-2.5 grid gap-2.5 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">
            Reason type
            <select
              value={item.source_type}
              onChange={(event) => {
                const nextType = event.target
                  .value as EstimateDraftItem["source_type"];
                onUpdate({
                  source_type: nextType,
                  source_id:
                    nextType === "requested_service" ? requestedServiceId : "",
                  source_label:
                    nextType === "requested_service"
                      ? requestedServiceName
                      : "",
                });
              }}
              className="sf-input mt-1 w-full p-2 text-xs font-normal"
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
            Specific finding / detail
            {item.source_type === "inspection_finding" ? (
              <select
                value={item.source_id || ""}
                onChange={(event) => {
                  const finding = findings.find(
                    (candidate) => candidate.id === event.target.value,
                  );
                  onUpdate({
                    source_id: event.target.value,
                    source_label: finding
                      ? `${finding.component}: ${finding.result || finding.description.slice(0, 120)}`
                      : "",
                  });
                }}
                className="sf-input mt-1 w-full p-2 text-xs font-normal"
              >
                <option value="">Select submitted finding...</option>
                {findings.map((finding) => (
                  <option key={finding.id} value={finding.id}>
                    {finding.component} · {finding.severity}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={item.source_label}
                onChange={(event) =>
                  onUpdate({ source_label: event.target.value })
                }
                className="sf-input mt-1 w-full p-2 text-xs font-normal"
                placeholder="Describe documented requirement"
              />
            )}
          </label>
        </div>
      )}
    </div>
  );
}
