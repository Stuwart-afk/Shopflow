"use client";

import InspectionPhotos from './InspectionPhotos';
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
            className="sf-no-print text-xs font-bold text-blue-600"
          >
            ← Back to repair job
          </Link>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b-2 border-blue-700 pb-5">
            <div>
              <div className="sf-kicker">ShopFlow / {report?.job_number || "Workshop"}</div>
              <h1 className="mt-2 text-3xl font-bold">Vehicle inspection report</h1>
            </div>
            {report?.status === "submitted" && (
              <button type="button" className="sf-no-print rounded-lg bg-blue-700 px-5 py-3 text-sm font-bold text-white"
                onClick={() => window.print()}>
                Print / Save as PDF
              </button>
            )}
          </div>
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
              {report.vehicle && (
                <div className="mt-6 flex flex-wrap justify-between gap-2 text-sm">
                  <strong>{report.vehicle.year} {report.vehicle.make} {report.vehicle.model} / {report.vehicle.plate_number}</strong>
                  {report.odometer_reading != null && <span>Odometer: {report.odometer_reading.toLocaleString()} km</span>}
                </div>
              )}
              <div className="sf-card mt-4 flex flex-wrap justify-between gap-4 p-5">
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
                      ? new Date(report.submitted_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", timeZoneName: "short" })
                      : "—"}
                  </p>
                </div>
              </div>
              <div className="mt-6 space-y-4">
                {report.no_issue_note&&<p className="sf-card p-5"><b>No issue found · </b>{report.no_issue_note}</p>}
                {report.findings?.map((finding, index) => (
                  <article className="sf-card break-words p-5 [overflow-wrap:anywhere]" key={finding.id || index}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h2 className="font-bold">
                        Finding {index + 1}: {finding.component}
                      </h2>
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold capitalize text-amber-700">
                        {finding.severity}
                      </span>
                    </div>
                    <InspectionPhotos photos={finding.photos}/>
                    <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2 print:grid-cols-2">
                      {finding.result&&<div>
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Result
                        </dt>
                        <dd className="mt-1">{finding.result}</dd>
                      </div>}
                      <div>
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Source
                        </dt>
                        <dd className="mt-1">
                          {finding.source.replaceAll("_", " ")}
                        </dd>
                      </div>
                      <div className="md:col-span-2 print:col-span-2">
                        <dt className="text-xs font-bold uppercase text-slate-400">
                          Description
                        </dt>
                        <dd className="mt-1 text-slate-700">
                          {finding.description}
                        </dd>
                      </div>
                      <div className="md:col-span-2 print:col-span-2">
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
