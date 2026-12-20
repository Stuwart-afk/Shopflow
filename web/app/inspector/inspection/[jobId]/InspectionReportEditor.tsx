"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import VehiclePhoto from "@/components/VehiclePhoto";
import InspectionPhotos from "@/components/InspectionPhotos";
import api, { staffApi } from "@/lib/api";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { getErrorMessage, type RepairJob } from "@/lib/types";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";
import { useSheet, blank, type Finding } from "@/lib/useSheet";
type VehicleHistoryEntry = {
  id: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  customer_name: string;
  jobs: RepairJob[];
};

const btn =
  "rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold hover:border-blue-400 disabled:opacity-50";
const primary =
  "sf-primary rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50";
const field = "sf-input mt-1 block w-full p-3 text-base font-normal";
const tones: Record<string, string> = {
  low: "bg-blue-50 text-blue-800",
  medium: "bg-yellow-100 text-yellow-900",
  high: "bg-orange-100 text-orange-900",
  critical: "bg-red-100 text-red-800",
};
import {compress} from '@/lib/compressEvidence';
export default function InspectionReportEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<RepairJob | null>(null),
    [loading, setLoading] = useState(true);
  const {
    report,
    setReport,
    busy,
    error,
    setError,
    items,
    note,
    locked,
    commit,
  } = useSheet(staffApi, jobId);
  const [mode, setMode] = useState<"edit" | "note" | "review" | null>(null),
    [draft, change] = useState(blank),
    [index, setIndex] = useState(-1),
    [text, setText] = useState(""),
    [upload, setUpload] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const saving = busy || upload;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<VehicleHistoryEntry | null>(
    null,
  );
  const [historyError, setHistoryError] = useState("");

  const openHistory = async () => {
    const vehicleId = job?.vehicle_id;
    if (!vehicleId) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const data = await staffApi.vehicleHistory({ vehicleId });
      setHistoryData(data.vehicles?.[0] ?? null);
    } catch (requestError: unknown) {
      setHistoryError(
        getErrorMessage(requestError, "Unable to load vehicle history."),
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<RepairJob[]>("/repair-jobs/inspector-assigned"),
      staffApi.getInspectionReport(jobId),
    ])
      .then(([res, r]) => {
        if (!active) return;
        setJob(res.data.find((j) => j.id === jobId) ?? null);
        setReport(r || null);
      })
      .catch((e) => {
        if (active) setError(getErrorMessage(e, "Could not load inspection."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [jobId, setReport, setError]);
  useRealtimeSync(() => {
    void api
      .get<RepairJob[]>("/repair-jobs/inspector-assigned")
      .then((res) => setJob(res.data.find((j) => j.id === jobId) ?? null))
      .catch(() => {});
  }, ["repair_jobs"]);
  useEffect(() => {
    if (!mode) return;
    const el = modal.current;
    el?.showModal();
    const prevent = (e: BeforeUnloadEvent) => {
      if (mode !== "review") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", prevent);
    return () => {
      el?.close();
      window.removeEventListener("beforeunload", prevent);
    };
  }, [mode]);
  function close() {
    if (!saving) {
      setMode(null);
      setError("");
    }
  }
  function edit(i: number) {
    setError("");
    change(items[i] ?? blank());
    setIndex(i);
    setMode("edit");
  }
  function documentNone() {
    setText(note);
    setError("");
    setMode("note");
  }
  async function persist(rows: Finding[], n = "", submit = false) {
    if (await commit(rows, n, submit)) setMode(null);
  }
  async function addPhotos(files: File[]) {
    if (!files.length) return;
    if (files.length + (draft.photos?.length ?? 0) > 3)
      return setError("Choose up to three photos.");
    setUpload(true);
    setError("");
    try {
      const added = await Promise.all(files.map(compress));
      change((d) => ({ ...d, photos: [...(d.photos ?? []), ...added] }));
    } catch {
      setError(
        "Select a smaller JPEG, PNG or WebP photo (maximum 12 MB each).",
      );
    } finally {
      setUpload(false);
    }
  }
  const cards = items.map((f, i) => (
    <article
      key={f.id ?? i}
      className="sf-card space-y-3 p-4 [overflow-wrap:anywhere] sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden font-mono text-xs text-slate-500 sm:inline">
            {String(i + 1).padStart(2, "0")}
          </span>
          <h3 className="font-bold">{f.component}</h3>
          <span
            className={
              "rounded-lg px-2 py-1 text-xs font-bold capitalize " +
              tones[f.severity]
            }
          >
            {f.severity}
          </span>
          <span className="text-xs text-slate-600">
            {f.source === "discovered_issue"
              ? "Discovered issue"
              : "Requested service"}
          </span>
        </div>
        {!locked && (
          <button
            className={btn}
            disabled={saving}
            type="button"
            aria-label={"Edit " + f.component}
            onClick={() => edit(i)}
          >
            Edit
          </button>
        )}
      </div>
      <div className="grid gap-4 border-t border-slate-100 pt-3 text-sm whitespace-pre-wrap sm:grid-cols-2">
        <div>
          <div className="sf-kicker mb-1">Finding</div>
          {f.description}
          {f.result && <p>Previous result · {f.result}</p>}
          <InspectionPhotos photos={f.photos} />
        </div>
        <div>
          <div className="sf-kicker mb-1">Recommendation</div>
          {f.recommendation}
        </div>
      </div>
    </article>
  ));
  const services =
    job?.appointment?.services
      ?.map((s) => s.service?.name)
      .filter(Boolean)
      .join(", ") || job?.appointment?.service?.name;
  const alert = error && (
    <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  );
  return (
    <StaffFrame role="inspector" active="Initial inspections">
      <div className="mx-auto max-w-6xl space-y-5 px-4 pt-5 pb-10 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            className="text-sm font-semibold text-blue-700"
            href="/inspector/dashboard?tab=initial"
          >
            ← Initial inspections
          </Link>
          {job && (
            <button className={btn} onClick={openHistory}>
              Vehicle history
            </button>
          )}
        </div>
        {!mode && alert}
        {loading ? (
          <p>Loading inspection…</p>
        ) : !job ? (
          <p>Inspection unavailable. Check your assignments.</p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div>
                <p className="sf-kicker">{job.job_number}</p>
                <h1 className="text-2xl font-bold">Initial inspection</h1>
              </div>
              <span
                className={statusBadgeClass(locked ? "submitted" : "draft")}
              >
                {locked ? "Submitted" : "Draft"}
              </span>
            </div>
            <div className="sf-card grid gap-4 p-5 md:grid-cols-2">
              <div className="flex items-center">
                <VehiclePhoto vehicle={job.vehicle} size={60} />
                <div>
                  <b>
                    {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
                  </b>
                  <p className="text-sm text-slate-600">
                    {job.vehicle?.plate_number}
                    {job.odometer_reading != null
                      ? " · " + job.odometer_reading.toLocaleString() + " km"
                      : ""}
                  </p>
                </div>
              </div>
              <div className="border-l-2 border-blue-200 pl-4">
                <p className="sf-kicker">
                  Requested service · {services || "General inspection"}
                </p>
                <p className="text-sm">
                  {job.complaint || "No concern recorded"}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Findings ({items.length})</h2>
              {!locked && (
                <button
                  disabled={saving}
                  className={primary}
                  onClick={() => edit(-1)}
                >
                  ＋ Add finding
                </button>
              )}
            </div>
            {cards.length ? (
              cards
            ) : (
              <div className="sf-card space-y-3 p-6 text-center">
                <b>{note ? "No issue found" : "No findings recorded"}</b>
                <p className="whitespace-pre-wrap">
                  {note ||
                    "Add a finding or document the checks performed if no issue was found."}
                </p>
                {!locked && (
                  <button className={btn} onClick={documentNone}>
                    {note ? "Edit inspection note" : "Document no issue found"}
                  </button>
                )}
              </div>
            )}
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white p-4 shadow-sm">
              <p role="status" className="text-sm text-emerald-800">
                {locked
                  ? "Submitted to advisor · Read only"
                  : busy
                    ? "Saving…"
                    : report
                      ? "Draft saved · " +
                        new Date(report.updated_at!).toLocaleTimeString()
                      : "Add a finding to begin"}
              </p>
              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <button
                    className={btn}
                    disabled={saving || (!items.length && !note)}
                    onClick={() => persist(items, note)}
                  >
                    Save draft
                  </button>
                  <button
                    className={primary}
                    disabled={saving || (!items.length && !note)}
                    onClick={() => {
                      setError("");
                      setMode("review");
                    }}
                  >
                    Review report →
                  </button>
                </div>
              )}
            </div>
            {mode && (
              <dialog
                ref={modal}
                aria-label="Inspection"
                onCancel={(e) => {
                  e.preventDefault();
                  close();
                }}
                className="m-auto max-h-[94dvh] w-[min(96vw,650px)] overflow-auto rounded-2xl bg-white text-slate-900 backdrop:bg-slate-950/55"
              >
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white p-5">
                  <div>
                    <p className="sf-kicker">
                      {job.vehicle?.plate_number} · {job.job_number}
                    </p>
                    <h2 className="text-lg font-bold">
                      {mode === "review"
                        ? "Advisor report"
                        : mode === "note"
                          ? "No issue found"
                          : index < 0
                            ? "Add finding"
                            : "Edit finding"}
                    </h2>
                  </div>
                  <button
                    disabled={saving}
                    aria-label="Close"
                    className={btn}
                    onClick={close}
                  >
                    ×
                  </button>
                </div>
                <form
                  className="space-y-4 p-5 text-sm font-semibold"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (saving) return;
                    if (mode === "review") void persist(items, note, true);
                    else if (mode === "note") {
                      if (!text.trim())
                        return setError("Describe the checks performed.");
                      void persist([], text);
                    } else {
                      if (
                        !draft.component.trim() ||
                        !draft.description.trim() ||
                        !draft.recommendation.trim()
                      )
                        return setError("Complete the finding.");
                      void persist(
                        index < 0
                          ? [...items, draft]
                          : items.map((f, i) => (i === index ? draft : f)),
                      );
                    }
                  }}
                >
                  {mode === "review" ? (
                    <>
                      <p className="rounded-xl bg-blue-50 p-3">
                        Submission locks this report and sends it to the
                        advisor. Repair work still requires approval.
                      </p>
                      {note && <p>No issue found · {note}</p>}
                      <div className="space-y-3 font-normal">{cards}</div>
                    </>
                  ) : mode === "note" ? (
                    <label>
                      What did you inspect?
                      <textarea
                        required
                        className={field}
                        rows={5}
                        maxLength={3000}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                      />
                    </label>
                  ) : (
                    <>
                      {note && (
                        <p>Saving a finding will replace the no-issue note.</p>
                      )}
                      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                        <label>
                          Component
                          <input
                            required
                            maxLength={200}
                            className={field}
                            placeholder="Front brake pads"
                            value={draft.component}
                            onChange={(e) =>
                              change({ ...draft, component: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Severity
                          <select
                            required
                            className={field}
                            value={draft.severity}
                            onChange={(e) =>
                              change({ ...draft, severity: e.target.value })
                            }
                          >
                            <option value="">Choose…</option>
                            {["Low", "Medium", "High", "Critical"].map((s) => (
                              <option key={s} value={s.toLowerCase()}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label className="block">
                        Finding
                        <textarea
                          required
                          rows={3}
                          className={field}
                          maxLength={3000}
                          placeholder="What did you observe and why does it matter?"
                          value={draft.description}
                          onChange={(e) =>
                            change({ ...draft, description: e.target.value })
                          }
                        />
                      </label>
                      <label className="block">
                        Recommendation
                        <textarea
                          required
                          rows={3}
                          className={field}
                          maxLength={2000}
                          placeholder="What work or further checks do you recommend?"
                          value={draft.recommendation}
                          onChange={(e) =>
                            change({ ...draft, recommendation: e.target.value })
                          }
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={draft.source === "discovered_issue"}
                          onChange={(e) =>
                            change({
                              ...draft,
                              source: e.target.checked
                                ? "discovered_issue"
                                : "requested_service",
                            })
                          }
                        />
                        Outside the requested service
                      </label>
                      <label className="block rounded-xl border border-dashed border-blue-300 p-3 text-blue-700">
                        Optional photos ({draft.photos?.length ?? 0}/3)
                        <input
                          className="mt-2 block w-full"
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp"
                          disabled={saving || draft.photos?.length === 3}
                          onChange={(e) => {
                            void addPhotos(Array.from(e.target.files ?? []));
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <InspectionPhotos photos={draft.photos} />
                      {draft.photos?.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          className={btn}
                          disabled={saving}
                          onClick={() =>
                            change({
                              ...draft,
                              photos: draft.photos?.filter((_, j) => j !== i),
                            })
                          }
                        >
                          Remove photo {i + 1}
                        </button>
                      ))}
                    </>
                  )}
                  {alert}
                  <div className="flex flex-wrap justify-between gap-2">
                    {mode === "edit" && index >= 0 ? (
                      <button
                        className={btn + " text-red-700"}
                        disabled={saving}
                        type="button"
                        onClick={() => {
                          if (window.confirm("Remove this finding?"))
                            void persist(items.filter((_, i) => i !== index));
                        }}
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        className={btn}
                        type="button"
                        disabled={saving}
                        onClick={close}
                      >
                        Cancel
                      </button>
                    )}
                    <button className={primary} disabled={saving}>
                      {upload
                        ? "Preparing photos…"
                        : busy
                          ? "Saving…"
                          : mode === "review"
                            ? "Submit to advisor"
                            : mode === "note"
                              ? "Save note"
                              : index < 0
                                ? "Add finding"
                                : "Save changes"}
                    </button>
                  </div>
                </form>
              </dialog>
            )}
          </>
        )}
      </div>
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="sf-kicker">Vehicle repair history</div>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {historyData
                    ? `${historyData.year} ${historyData.make} ${historyData.model}`
                    : `${job?.vehicle?.year || ""} ${job?.vehicle?.make || ""} ${job?.vehicle?.model || ""}`}
                </h2>
                <p className="text-xs text-slate-500">
                  Plate:{" "}
                  <span className="font-mono font-bold">
                    {historyData?.plate_number || job?.vehicle?.plate_number}
                  </span>
                  {historyData?.customer_name
                    ? ` · Owner: ${historyData.customer_name}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {historyLoading ? (
                <p className="text-xs text-slate-500">Loading history...</p>
              ) : historyError ? (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">
                  {historyError}
                </div>
              ) : !historyData?.jobs?.length ? (
                <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                  No repair history recorded for this vehicle yet.
                </p>
              ) : (
                historyData.jobs.map((hj) => (
                  <div
                    key={hj.id}
                    className="rounded-xl border border-slate-200 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-600">
                        {hj.job_number}
                      </span>
                      <span className={statusBadgeClass(hj.status)}>
                        {statusLabel(hj.status)}
                      </span>
                    </div>
                    {hj.complaint && (
                      <p className="mt-2 text-slate-700">
                        <b>Concern:</b> {hj.complaint}
                      </p>
                    )}
                    {hj.work_performed && (
                      <p className="mt-1 text-slate-700">
                        <b>Work done:</b> {hj.work_performed}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </StaffFrame>
  );
}
