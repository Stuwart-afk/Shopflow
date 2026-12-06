"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import api from "@/lib/api";

export default function InspectorDashboard() {
  const router = useRouter();
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError("");
      const response = await api.get("/repair-jobs/inspector-assigned");
      setJobs(response.data);
    } catch (requestError: any) {
      setError(
        requestError.response?.data?.message ||
          "Unable to load assigned inspections.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <main className="sf-page min-h-screen p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">W01 / inspection desk</div>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">
              Assigned inspections
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Only repair jobs assigned to your inspector account are shown.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              onClick={() => {
                localStorage.clear();
                router.push("/login");
              }}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:border-blue-600"
            >
              Sign out
            </button>
          </div>
        </header>
        {error && (
          <div className="mt-6 flex items-center justify-between rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => setError("")} className="font-bold">
              Dismiss
            </button>
          </div>
        )}
        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="sf-card p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Assigned jobs
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {loading ? "—" : jobs.length}
            </p>
          </div>
          <div className="sf-card p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Checked in
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {loading ? "—" : jobs.filter((job) => job.checked_in_at).length}
            </p>
          </div>
        </section>
        <section className="mt-8">
          <h2 className="text-lg font-bold text-slate-800">Your workload</h2>
          {loading ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {[1, 2].map((item) => (
                <div
                  key={item}
                  className="sf-card h-40 animate-pulse bg-slate-100"
                />
              ))}
            </div>
          ) : jobs.length ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {jobs.map((job) => (
                <article key={job.id} className="sf-card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-slate-800">
                      {job.job_number}
                    </h3>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold capitalize text-blue-700">
                      {job.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="mt-4 font-medium text-slate-700">
                    {job.vehicle?.make} {job.vehicle?.model}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {job.vehicle?.plate_number}
                  </p>
                  <p className="mt-4 text-sm text-slate-600">
                    {job.complaint || "No complaint provided."}
                  </p>
                  <p className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-400">
                    {job.checked_in_at
                      ? `Checked in ${new Date(job.checked_in_at).toLocaleString()}`
                      : "Awaiting check-in"}
                  </p>
                  <Link
                    href={`/inspector/inspection/${job.id}`}
                    className="mt-4 inline-block rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"
                  >
                    Open inspection report
                  </Link>
                  {["completed_for_quality_check", "quality_check"].includes(job.status) && (
                    <Link
                      href={`/inspector/quality/${job.id}`}
                      className="mt-4 ml-2 inline-block rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white"
                    >
                      {job.status === "quality_check" ? "Continue final inspection" : "Start final inspection"}
                    </Link>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="sf-card mt-4 p-8 text-center">
              <h3 className="font-bold text-slate-800">
                No assigned inspections
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                New assignments from a service advisor will appear here.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
