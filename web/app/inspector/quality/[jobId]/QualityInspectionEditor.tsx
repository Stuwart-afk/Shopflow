"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { staffApi } from "@/lib/api";

type Check = {
  id: string;
  label: string;
  is_required: boolean;
  result?: "pass" | "fail" | null;
  notes?: string | null;
  failure_reason?: string | null;
};

export default function QualityInspectionEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<any>(null);
  const [attempt, setAttempt] = useState<any>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [notes, setNotes] = useState("");
  const [extraLabel, setExtraLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await staffApi.getQualityInspectionContext(jobId);
      setJob(data);
      const latest = data.quality_inspections?.[0] ?? null;
      setAttempt(latest);
      setChecks(latest?.checklist_items ?? []);
      setNotes(latest?.notes ?? "");
      setError("");
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to load final inspection.");
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => { void load(); }, [load]);

  const start = async () => {
    setSaving(true);
    setError("");
    try {
      await staffApi.startQualityInspection(jobId);
      await load();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to start final inspection.");
    } finally {
      setSaving(false);
    }
  };

  const canEdit = job?.status === "quality_check" && attempt?.status === "draft";
  const canStart = job?.status === "completed_for_quality_check" ||
    (job?.status === "quality_check" && !attempt);

  const updateCheck = (index: number, patch: Partial<Check>) =>
    setChecks((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));

  const saveDraft = async () => {
    if (!attempt || !canEdit) return false;
    setSaving(true);
    setError("");
    try {
      const saved = await staffApi.updateQualityInspection(jobId, attempt.id, {
        notes,
        checklist_items: checks.map((check) => ({
          id: check.id,
          ...(check.result ? { result: check.result } : {}),
          notes: check.notes ?? "",
          failure_reason: check.result === "pass" ? null : check.failure_reason ?? null,
        })),
      });
      setAttempt(saved);
      setChecks(saved.checklist_items ?? []);
      setMessage("Draft saved.");
      return true;
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to save the draft.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addCheck = async () => {
    if (!attempt || !extraLabel.trim()) return;
    setSaving(true);
    try {
      const saved = await staffApi.addQualityInspectionCheck(jobId, attempt.id, extraLabel.trim());
      setAttempt(saved);
      setChecks(saved.checklist_items ?? []);
      setExtraLabel("");
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to add the check.");
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!attempt || !canEdit) return;
    if (checks.some((check) => check.is_required && !check.result)) {
      setError("Mark every required check pass or fail before submitting.");
      return;
    }
    if (checks.some((check) => check.result === "fail" && (check.failure_reason ?? "").trim().length < 15)) {
      setError("Each failed check needs a meaningful reason of at least 15 characters.");
      return;
    }
    if (!window.confirm("Submit this final inspection? The attempt will be locked.")) return;
    const saved = await saveDraft();
    if (!saved) return;
    setSaving(true);
    try {
      const submitted = await staffApi.submitQualityInspection(jobId, attempt.id);
      setMessage(submitted.outcome === "passed" ? "Inspection passed; job is ready for pickup." : "Inspection failed; job returned for corrections.");
      await load();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to submit final inspection.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <main className="sf-page p-8">Loading final inspection...</main>;

  return (
    <main className="sf-page min-h-screen p-5 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/inspector/dashboard" className="text-xs font-bold text-blue-600">← Back to assigned inspections</Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">W01 / final quality inspection</div>
            <h1 className="mt-2 text-3xl font-bold">Final inspection</h1>
            <p className="mt-1 text-sm text-slate-500">{job?.job_number} · {job?.vehicle?.make} {job?.vehicle?.model} · {job?.vehicle?.plate_number}</p>
          </div>
          <span className="rounded-full bg-teal-50 px-3 py-2 text-xs font-bold capitalize text-teal-700">{String(job?.status ?? "").replaceAll("_", " ")}</span>
        </div>
        {error && <div className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {message && <div className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}
        {canStart && <button disabled={saving} onClick={start} className="sf-primary mt-6 rounded-lg px-4 py-2 text-xs font-bold">{saving ? "Starting..." : "Start final inspection"}</button>}
        {job?.status === "in_progress" && attempt?.outcome === "failed" && <div className="sf-card mt-6 p-5 text-sm text-amber-800">The mechanic is correcting failed items. Reinspection becomes available after the job is resubmitted.</div>}
        {attempt && <section className="sf-card mt-6 p-5">
          <div className="flex items-center justify-between"><h2 className="font-bold">Checklist · attempt {attempt.attempt_number}</h2><span className="text-xs font-bold uppercase text-slate-500">{attempt.status === "draft" ? "Draft" : attempt.outcome ?? "Submitted"}</span></div>
          <div className="mt-4 space-y-4">
            {checks.map((check, index) => <article key={check.id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3"><h3 className="font-bold text-slate-800">{check.label}</h3><span className="text-xs text-slate-500">{check.is_required ? "Required" : "Optional"}</span></div>
              <div className="mt-3 flex gap-2">
                <button disabled={!canEdit || saving} onClick={() => updateCheck(index, { result: "pass", failure_reason: null })} className={`rounded-lg px-3 py-2 text-xs font-bold ${check.result === "pass" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}>Pass</button>
                <button disabled={!canEdit || saving} onClick={() => updateCheck(index, { result: "fail" })} className={`rounded-lg px-3 py-2 text-xs font-bold ${check.result === "fail" ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700"}`}>Fail</button>
              </div>
              {check.result === "fail" && <textarea disabled={!canEdit} value={check.failure_reason ?? ""} onChange={(event) => updateCheck(index, { failure_reason: event.target.value })} className="sf-input mt-3 min-h-20 w-full p-3 text-sm" placeholder="Explain what failed and what must be corrected" />}
              <textarea disabled={!canEdit} value={check.notes ?? ""} onChange={(event) => updateCheck(index, { notes: event.target.value })} className="sf-input mt-3 min-h-16 w-full p-3 text-sm" placeholder="Optional check notes" />
            </article>)}
          </div>
          {canEdit && <div className="mt-5 flex gap-2"><input value={extraLabel} onChange={(event) => setExtraLabel(event.target.value)} className="sf-input flex-1 p-3 text-sm" placeholder="Additional required check" /><button disabled={saving || !extraLabel.trim()} onClick={addCheck} className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white">Add check</button></div>}
          <textarea disabled={!canEdit} value={notes} onChange={(event) => setNotes(event.target.value)} className="sf-input mt-5 min-h-24 w-full p-3 text-sm" placeholder="Overall inspection notes" />
          {canEdit && <div className="mt-5 flex gap-2"><button disabled={saving} onClick={saveDraft} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold">Save draft</button><button disabled={saving} onClick={submit} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">Submit pass / fail</button></div>}
        </section>}
      </div>
    </main>
  );
}
