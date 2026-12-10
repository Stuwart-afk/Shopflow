"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import { staffApi } from "@/lib/api";
import { getErrorMessage, type InspectionReport } from "@/lib/types";

export default function AdvisorInspectionReview({
  jobId,
  role = "advisor",
}: {
  jobId: string;
  role?: "admin" | "advisor";
}) {
  const basePath = role === "admin" ? "/admin" : "/advisor";
  const frameActive = role === "admin" ? "Live operations" : "Repair jobs";
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    staffApi
      .getInspectionReport(jobId)
      .then(setReport)
      .catch((requestError: unknown) =>
        setError(
          getErrorMessage(
            requestError,
            "Unable to load submitted inspection report.",
          ),
        ),
      )
      .finally(() => setLoading(false));
  }, [jobId]);
  return (
    <StaffFrame role={role} active={frameActive}>
      <main className="sf-page p-5 lg:p-10">
        <div className="mx-auto max-w-5xl">
          <Link
            href={`${basePath}/repair-jobs/${jobId}`}
            className="text-xs font-bold text-blue-600"
          >
            ← Back to repair job
          </Link>
          <h1 className="mt-5 text-3xl font-bold">Inspection report review</h1>
          <p className="mt-1 text-sm text-slate-500">
            Submitted findings are read-only and do not approve or authorize
            repairs.
          </p>
          {loading && (
            <div className="sf-card mt-8 p-6 text-sm text-slate-500">
              Loading report...
            </div>
          )}
          {error && (
            <div className="mt-8 rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}
          {report && (
            <>
              <div className="sf-card mt-8 flex flex-wrap justify-between gap-4 p-5">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Status
                  </p>
                  <p className="mt-1 font-bold text-emerald-700">Submitted</p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Inspector
                  </p>
                  <p className="mt-1 font-semibold">
                    {report.submitter?.name || "Inspector"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Submitted
                  </p>
                  <p className="mt-1 text-sm">
                    {report.submitted_at
                      ? new Date(report.submitted_at).toLocaleString()
                      : "—"}
                  </p>
                </div>
              </div>
              <div className="mt-6 space-y-4">
                {report.findings?.map((finding, index) => (
                  <article className="sf-card p-5" key={finding.id || index}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h2 className="font-bold">
                        Finding {index + 1}: {finding.component}
                      </h2>
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold capitalize text-amber-700">
                        {finding.severity}
                      </span>
                    </div>
                    <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
                      <div>
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Result
                        </dt>
                        <dd className="mt-1">{finding.result}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Source
                        </dt>
                        <dd className="mt-1">
                          {finding.source.replaceAll("_", " ")}
                        </dd>
                      </div>
                      <div className="md:col-span-2">
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Description
                        </dt>
                        <dd className="mt-1 text-slate-700">
                          {finding.description}
                        </dd>
                      </div>
                      <div className="md:col-span-2">
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Recommendation
                        </dt>
                        <dd className="mt-1 text-slate-700">
                          {finding.recommendation}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      </main>
    </StaffFrame>
  );
}
