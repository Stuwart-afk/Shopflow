"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import VehiclePhoto from "@/components/VehiclePhoto";
import InspectionPhotos from "@/components/InspectionPhotos";
import { staffApi } from "@/lib/api";
import { compress } from "@/lib/compressEvidence";
import { useQc, type Check } from "@/lib/useQc";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import type { RepairJob } from "@/lib/types";
import { allEstimateItems } from "@/lib/workflow";

const button =
  "min-h-11 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold hover:border-blue-400 disabled:opacity-50";
const primary =
  "sf-primary min-h-11 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50";
const link = "min-h-11 text-sm font-semibold text-blue-700";
export default function QualityInspectionEditor({ jobId }: { jobId: string }) {
  const q = useQc(staffApi, jobId),
    { a, editable, job, panel, selected, busy } = q;
  const modal = useRef<HTMLDialogElement>(null);
  useRealtimeSync(() => {
    if (!busy && !panel && !editable) void q.load();
  }, ["repair_jobs"]);
  useEffect(() => {
    if (!panel) return;
    const dialog = modal.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [panel]);
  const pending = q.pending.length,
    failed = q.failed.length,
    approved = allEstimateItems(job as RepairJob).filter(
      (i) => i.decision === "approved",
    );
  const notice = q.startable
    ? "Start a fresh check of every approved repair."
    : editable
      ? q.summary
      : a?.outcome === "failed"
        ? "Waiting for the mechanic to resubmit corrected work."
        : a?.outcome === "passed"
          ? "Inspection passed; job is ready for pickup."
          : "Waiting for mechanic handoff.";
  const action = q.startable ? (
    <button className={primary} disabled={busy} onClick={q.start}>
      {a ? "Start reinspection" : "Start final inspection"}
    </button>
  ) : a ? (
    <button
      className={primary}
      disabled={busy}
      onClick={() => q.open("review")}
    >
      {editable ? "Review report" : "View report"}
    </button>
  ) : null;
  const error = q.error && (
    <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
      {q.error}
    </p>
  );
  function report(rows: Check[]) {
    return rows.map((c) => (
      <div
        key={c.id}
        className="space-y-1 border-b border-slate-200 py-3 text-sm [overflow-wrap:anywhere]"
      >
        <div className="flex justify-between gap-3">
          <b>{c.label}</b>
          <strong
            className={
              c.result === "fail"
                ? "text-red-700"
                : c.result
                  ? "text-emerald-700"
                  : "text-slate-500"
            }
          >
            {c.result === "pass"
              ? "Pass"
              : c.result === "fail"
                ? "Fail"
                : "Pending"}
          </strong>
        </div>
        {c.notes && <p>{c.notes}</p>}
        {c.failure_reason && <p className="text-red-800">{c.failure_reason}</p>}
        <InspectionPhotos photos={c.photos} />
      </div>
    ));
  }
  async function attach(files: File[]) {
    if (!files.length) return;
    if (q.photos.length + files.length > 3)
      return q.setError("Attach up to three photos per failed check.");
    q.setError("");
    q.picking(true);
    try {
      q.setPhotos([...q.photos, ...(await Promise.all(files.map(compress)))]);
    } catch {
      q.setError("Choose a JPEG, PNG or WebP photo up to 12 MB.");
    } finally {
      q.picking(false);
    }
  }
  return (
    <StaffFrame role="inspector" active="Final QC">
      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5 pb-32 text-slate-900 [overflow-wrap:anywhere] md:px-8 xl:pb-12">
        <div className="flex justify-between">
          <Link href="/inspector/dashboard?tab=quality" className={link}>
            ← Inspection desk
          </Link>
          <button className={link} onClick={q.load} disabled={busy}>
            Refresh
          </button>
        </div>
        {!panel && error}
        {!job ? (
          busy && <p>Loading final inspection…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="sf-kicker">
                  {job.job_number} · Attempt{" "}
                  {(a?.attempt_number ?? 0) + (q.startable ? 1 : 0)}
                </div>
                <h1 className="text-2xl font-bold">Final inspection</h1>
              </div>
              <span className="rounded-lg bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-800">
                {q.result}
              </span>
            </div>
            <div className="sf-card grid gap-5 p-5 md:grid-cols-[1fr_1.5fr]">
              <div className="flex items-center">
                <VehiclePhoto vehicle={(job as RepairJob).vehicle} size={56} />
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
                  Mechanic handoff · {job.assigned_mechanic?.name || "Workshop"}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm">
                  {job.work_performed || "No work summary recorded."}
                </p>
              </div>
            </div>
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 space-y-4">
                <section className="sf-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <h2 className="text-lg font-bold">
                      {q.startable ? "Approved work" : "Repair verification"}
                    </h2>
                    {!q.startable && a && (
                      <div className="flex rounded-xl bg-slate-100 p-1">
                        {["All", "Pending", "Failed"].map((t, i) => (
                          <button
                            key={t}
                            aria-pressed={q.filter === t}
                            className="rounded-lg px-3 py-2 text-xs font-bold aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
                            onClick={() => q.tab(t)}
                          >
                            {t} {[q.rows.length, pending, failed][i]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {q.startable
                    ? approved.map((i) => (
                        <p
                          key={i.id}
                          className="border-t border-slate-100 px-5 py-3"
                        >
                          {i.description}
                        </p>
                      ))
                    : q.visible.map((c) => {
                        const old = q.previous(c);
                        return (
                          <article
                            key={c.id}
                            className={
                              "space-y-2 border-t border-slate-200 p-4 sm:px-5 " +
                              (c.result === "fail"
                                ? "border-l-4 border-l-red-500 bg-red-50/60"
                                : "")
                            }
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <h3 className="font-bold">{c.label}</h3>
                                <div className="text-xs text-slate-600">
                                  {c.estimate_revision_item_id
                                    ? "Approved work"
                                    : "Inspector check"}{" "}
                                  ·{" "}
                                  {c.is_required === false
                                    ? "Optional"
                                    : "Required"}
                                  {editable && (
                                    <button
                                      disabled={busy}
                                      className="ml-3 py-2 font-semibold text-blue-700"
                                      onClick={() => q.open("note", c)}
                                    >
                                      {c.notes ? "Edit note" : "+ Note"}
                                    </button>
                                  )}
                                </div>
                              </div>
                              {editable ? (
                                <div className="flex shrink-0 gap-2">
                                  <button
                                    aria-label="Pass"
                                    disabled={busy || c.result === "pass"}
                                    aria-pressed={c.result === "pass"}
                                    className={
                                      button +
                                      " flex-1 text-emerald-800 aria-pressed:border-emerald-400 aria-pressed:bg-emerald-100 aria-pressed:opacity-100"
                                    }
                                    onClick={() => q.pass(c)}
                                  >
                                    ✓ Pass
                                  </button>
                                  <button
                                    aria-label="Fail"
                                    disabled={busy}
                                    aria-pressed={c.result === "fail"}
                                    className={
                                      button +
                                      " flex-1 text-red-700 aria-pressed:border-red-400 aria-pressed:bg-red-100"
                                    }
                                    onClick={() => q.open("fail", c)}
                                  >
                                    ✕ Fail
                                  </button>
                                </div>
                              ) : (
                                <b className="capitalize">{c.result || "—"}</b>
                              )}
                            </div>
                            {old && (
                              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                                Previous failure · {old.failure_reason}
                              </p>
                            )}
                            {c.notes && <p className="text-sm">{c.notes}</p>}
                            {c.result === "fail" && (
                              <>
                                <p className="text-sm text-red-800">
                                  {c.failure_reason}
                                </p>
                                <InspectionPhotos photos={c.photos} />
                                {editable && (
                                  <button
                                    disabled={busy}
                                    className={link}
                                    onClick={() => q.open("fail", c)}
                                  >
                                    Edit reason and photos
                                  </button>
                                )}
                              </>
                            )}
                          </article>
                        );
                      })}
                  {!q.startable && !q.visible.length && (
                    <p className="p-5 text-slate-600">No checks to show.</p>
                  )}
                  {editable && (
                    <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-4 py-2">
                      <button
                        className={link}
                        disabled={busy}
                        onClick={() => q.open("add")}
                      >
                        ＋ Add check
                      </button>
                      <button
                        className={link}
                        disabled={busy}
                        onClick={() => q.open("note")}
                      >
                        {a.notes ? "Edit" : "Add"} inspection notes
                      </button>
                    </div>
                  )}
                  {!q.startable && a?.notes && (
                    <p className="p-4 text-sm">{a.notes}</p>
                  )}
                </section>
                <details className="sf-card p-5">
                  <summary className="cursor-pointer font-semibold">
                    Customer concern & initial findings
                  </summary>
                  <p className="mt-3">{job.complaint}</p>
                  {job.inspection_report?.no_issue_note}
                  {job.inspection_report?.findings?.map((f, i) => (
                    <p className="mt-2 text-sm" key={i}>
                      <b>{f.component}</b> · {f.description} {f.recommendation}
                    </p>
                  ))}
                </details>
                {(q.startable ? job.quality_inspections : q.prior)?.map(
                  (prev) => (
                    <details key={prev.id} className="sf-card p-5">
                      <summary className="cursor-pointer font-bold">
                        Attempt {prev.attempt_number} · {prev.outcome} ·{" "}
                        {prev.submitted_at &&
                          new Date(prev.submitted_at).toLocaleDateString()}
                      </summary>
                      {report(prev.checklist_items ?? [])}
                      {prev.notes}
                    </details>
                  ),
                )}
              </div>
              <aside className="sf-card space-y-4 p-5 xl:sticky xl:top-24">
                <h2 className="font-bold">QC summary</h2>
                {!q.startable && (
                  <>
                    <div className="flex gap-1">
                      {q.rows.map((c) => (
                        <span
                          key={c.id}
                          className={
                            "h-2 flex-1 rounded " +
                            (c.result === "fail"
                              ? "bg-red-500"
                              : c.result
                                ? "bg-emerald-600"
                                : "bg-slate-200")
                          }
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-slate-200 text-center text-xs">
                      {["Passed", "Failed", "Pending"].map((s, i) => (
                        <div key={s}>
                          <b className="block text-xl">
                            {[q.passed.length, failed, pending][i]}
                          </b>
                          {s}
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <div
                  className={
                    "rounded-xl p-4 text-sm " +
                    (failed && !q.startable
                      ? "bg-red-50 text-red-900"
                      : "bg-blue-50 text-blue-900")
                  }
                >
                  <b>{q.result}</b>
                  <p className="mt-1">{notice}</p>
                </div>
                <div className="hidden flex-col xl:flex">{action}</div>
                {editable && (
                  <p
                    role="status"
                    className="text-center text-xs text-slate-600"
                  >
                    {busy ? "Saving…" : "Decisions saved automatically"}
                  </p>
                )}
              </aside>
            </div>
            <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 border-t border-slate-200 bg-white p-3 pb-[calc(12px+env(safe-area-inset-bottom))] xl:hidden">
              <div className="text-xs">
                <b>{q.result}</b>
                {editable && (
                  <p>
                    {pending} pending · {failed} failed
                  </p>
                )}
              </div>
              {action}
            </div>
            {panel && (
              <dialog
                ref={modal}
                aria-label={q.heading}
                onCancel={(e) => {
                  e.preventDefault();
                  q.close();
                }}
                className="m-auto max-h-[92dvh] w-[min(94vw,530px)] space-y-4 overflow-auto rounded-2xl p-5 backdrop:bg-slate-950/60"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">{q.heading}</h2>
                  <button
                    aria-label="Close"
                    className={button}
                    disabled={busy}
                    onClick={q.close}
                  >
                    ×
                  </button>
                </div>
                {selected && <b className="block">{selected.label}</b>}
                {panel === "review" ? (
                  <>
                    {report(q.rows)}
                    <p>{a.notes}</p>
                    <p className="rounded-xl bg-slate-100 p-3 text-sm">
                      {notice}
                    </p>
                  </>
                ) : panel === "pass" ? (
                  <p>
                    Changing this to Pass removes the draft failure reason and
                    photos. Confirm only after verification.
                  </p>
                ) : (
                  <>
                    <label className="block text-sm font-semibold">
                      {panel === "fail"
                        ? "What failed and what needs correction?"
                        : panel === "add"
                          ? "Check name"
                          : "Notes"}
                      <textarea
                        rows={4}
                        className="sf-input mt-2 w-full p-3 text-base font-normal"
                        maxLength={
                          panel === "add"
                            ? 200
                            : panel === "note" && !selected
                              ? 5000
                              : 2000
                        }
                        value={q.text}
                        onChange={(e) => q.setText(e.target.value)}
                      />
                    </label>
                    {panel === "fail" && (
                      <>
                        <p className="text-sm text-slate-600">
                          At least 15 characters. The mechanic will see the
                          reason and photos.
                        </p>
                        <label className="block rounded-xl border border-dashed border-blue-300 p-3 text-sm">
                          Optional photos ({q.photos.length}/3)
                          <input
                            className="mt-2 block w-full"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            disabled={busy || q.photos.length === 3}
                            onChange={(e) => {
                              void attach(Array.from(e.target.files ?? []));
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <InspectionPhotos photos={q.photos} />
                        {q.photos.map((_, i) => (
                          <button
                            className={button}
                            disabled={busy}
                            key={i}
                            onClick={() =>
                              q.setPhotos(q.photos.filter((_, j) => i !== j))
                            }
                          >
                            Remove photo {i + 1}
                          </button>
                        ))}
                      </>
                    )}
                  </>
                )}
                {error}
                <div className="flex flex-wrap justify-end gap-2">
                  <button disabled={busy} className={button} onClick={q.close}>
                    Back
                  </button>
                  {panel === "review" && pending > 0 && editable ? (
                    <button
                      className={primary}
                      onClick={() => {
                        q.close();
                        q.tab("Pending");
                      }}
                    >
                      Show pending checks
                    </button>
                  ) : (
                    (panel !== "review" || editable) && (
                      <button
                        className={primary}
                        disabled={busy}
                        onClick={q.submit}
                      >
                        {q.action}
                      </button>
                    )
                  )}
                </div>
              </dialog>
            )}
          </>
        )}
      </main>
    </StaffFrame>
  );
}
