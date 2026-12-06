"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { staffApi } from "@/lib/api";

type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: "low" | "medium" | "high" | "critical";
  recommendation: string;
  source: "requested_service" | "discovered_issue";
};

const blank = (): Finding => ({
  component: "",
  description: "",
  result: "",
  severity: "low",
  recommendation: "",
  source: "requested_service",
});

export default function InspectionReportEditor({ jobId }: { jobId: string }) {
  const [report, setReport] = useState<any>(null);
  const [findings, setFindings] = useState<Finding[]>([blank()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    staffApi
      .getInspectionReport(jobId)
      .then((data) => {
        setReport(data);
        setFindings(data?.findings?.length ? data.findings : [blank()]);
      })
      .catch((requestError: any) => {
        if (requestError.response?.status !== 404)
          setError(
            requestError.response?.data?.message ||
              "Unable to load inspection report.",
          );
      })
      .finally(() => setLoading(false));
  }, [jobId]);

  const update = (index: number, field: keyof Finding, value: string) => {
    setFindings((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? ({ ...item, [field]: value } as Finding) : item,
      ),
    );
  };

  const save = async () => {
    if (
      findings.some(
        (item) =>
          !item.component.trim() ||
          !item.description.trim() ||
          !item.result.trim() ||
          !item.recommendation.trim(),
      )
    ) {
      setError("Complete every required finding field before saving.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = report
        ? await staffApi.updateInspectionReport(jobId, findings)
        : await staffApi.createInspectionReport(jobId, findings);
      setReport(saved);
      setFindings(saved.findings);
      setMessage("Draft saved.");
    } catch (requestError: any) {
      setError(
        requestError.response?.data?.message ||
          "Unable to save inspection draft.",
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!report) {
      setError("Save the draft before submitting.");
      return;
    }
    if (
      !window.confirm(
        "Submit this inspection report? Submitted findings cannot be edited.",
      )
    )
      return;
    setSaving(true);
    setError("");
    try {
      const submitted = await staffApi.submitInspectionReport(jobId);
      setReport(submitted);
      setFindings(submitted.findings);
      setMessage("Inspection report submitted.");
    } catch (requestError: any) {
      setError(
        requestError.response?.data?.message ||
          "Unable to submit inspection report.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return <main className="sf-page p-8">Loading inspection report...</main>;
  const readOnly = report?.status === "submitted";
  return (
    <main className="sf-page min-h-screen p-5 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/inspector/dashboard"
          className="text-xs font-bold text-blue-600"
        >
          ← Back to assigned inspections
        </Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">W01 / initial inspection</div>
            <h1 className="mt-2 text-3xl font-bold">Inspection findings</h1>
            <p className="mt-1 text-sm text-slate-500">
              Record what was observed without authorizing repair work.
            </p>
          </div>
          {readOnly ? (
            <span className="rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
              Submitted{" "}
              {report.submitted_at
                ? new Date(report.submitted_at).toLocaleString()
                : ""}
            </span>
          ) : (
            <div className="flex gap-2">
              <button
                disabled={saving}
                onClick={save}
                className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
              >
                {saving ? "Saving..." : "Save draft"}
              </button>
              <button
                disabled={saving || !report}
                onClick={submit}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Submit report
              </button>
            </div>
          )}
        </div>
        {error && (
          <div className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {message && (
          <div className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">
            {message}
          </div>
        )}
        <div className="mt-8 space-y-5">
          {findings.map((finding, index) => (
            <article className="sf-card p-5" key={finding.id || `new-${index}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Finding {index + 1}</h2>
                {!readOnly && index === findings.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setFindings((items) => [...items, blank()])}
                    className="text-xs font-bold text-blue-600"
                  >
                    + Add finding
                  </button>
                )}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">
                  Component
                  <input
                    disabled={readOnly}
                    value={finding.component}
                    onChange={(e) => update(index, "component", e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Brake system"
                  />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Result
                  <input
                    disabled={readOnly}
                    value={finding.result}
                    onChange={(e) => update(index, "result", e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Front pads worn"
                  />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Severity
                  <select
                    disabled={readOnly}
                    value={finding.severity}
                    onChange={(e) => update(index, "severity", e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Source
                  <select
                    disabled={readOnly}
                    value={finding.source}
                    onChange={(e) => update(index, "source", e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  >
                    <option value="requested_service">Requested service</option>
                    <option value="discovered_issue">
                      Newly discovered issue
                    </option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600 md:col-span-2">
                  Description
                  <textarea
                    disabled={readOnly}
                    value={finding.description}
                    onChange={(e) =>
                      update(index, "description", e.target.value)
                    }
                    className="sf-input mt-2 min-h-24 w-full p-3 text-sm"
                    placeholder="Describe what was observed"
                  />
                </label>
                <label className="text-xs font-bold text-slate-600 md:col-span-2">
                  Recommendation
                  <textarea
                    disabled={readOnly}
                    value={finding.recommendation}
                    onChange={(e) =>
                      update(index, "recommendation", e.target.value)
                    }
                    className="sf-input mt-2 min-h-20 w-full p-3 text-sm"
                    placeholder="Suggested next step"
                  />
                </label>
              </div>
              <p className="mt-4 text-xs text-slate-400">
                Attachments are unavailable because no file-storage service is
                configured.
              </p>
            </article>
          ))}
        </div>
        <p className="mt-6 text-xs text-slate-500">
          Submitting records the inspector and timestamp. Findings do not
          authorize repairs or change the repair-job status.
        </p>
      </div>
    </main>
  );
}
