"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import SuccessModal from "@/components/SuccessModal";
import { staffApi } from "@/lib/api";
import { getErrorMessage, type RepairJob, type StaffUser } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";

const PAGE_SIZE_OPTIONS = [8, 15, 25];

export default function InspectorsContent({
  embedded = false,
  admin = false,
}: {
  embedded?: boolean;
  admin?: boolean;
}) {
  const [inspectors, setInspectors] = useState<StaffUser[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [inspectorFilter, setInspectorFilter] = useState("all");
  const [showDelivered, setShowDelivered] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setError("");
      const [people, repairJobs] = await Promise.all([
        staffApi.inspectors(),
        staffApi.staffWorkspace("inspectors").then((w) => w.jobs),
      ]);
      setInspectors(people);
      setJobs(repairJobs);
    } catch (requestError: unknown) {
      if (!silent) {
        setError(
          getErrorMessage(requestError, "Unable to load inspector data."),
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const live = useRealtimeSync(() => load(true), ["repair_jobs"]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (!showDelivered && ["delivered", "cancelled"].includes(job.status)) {
        return false;
      }
      if (
        inspectorFilter !== "all" &&
        job.assigned_inspector?.id !== inspectorFilter
      ) {
        return false;
      }
      const matchesSearch =
        !term ||
        [
          job.job_number,
          job.complaint,
          job.vehicle?.plate_number,
          job.vehicle?.make,
          job.vehicle?.model,
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(term),
        );
      const matchesStatus = status === "all" || job.status === status;
      return matchesSearch && matchesStatus;
    });
  }, [jobs, search, status, inspectorFilter, showDelivered]);

  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleJobs = filteredJobs.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const assign = async (jobId: string, inspectorId: string) => {
    setSavingId(jobId);
    setMessage("");
    setError("");
    try {
      await staffApi.assignInspector(jobId, inspectorId);
      setMessage("Inspector assignment saved.");
      await load();
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Assignment failed."));
    } finally {
      setSavingId("");
    }
  };

  const content = (
    <main className="sf-page p-5 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="sf-kicker">Inspector operations</div>
          <h1 className="mt-2 text-3xl font-bold">Vehicle inspectors</h1>
          <p className="mt-1 text-sm text-slate-500">
            Assign checked-in vehicles and monitor active inspection workload.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {live && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Live
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-6 flex items-center justify-between rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={() => setError("")} className="font-bold">
            Dismiss
          </button>
        </div>
      )}
      <SuccessModal
        open={Boolean(message)}
        title="Inspector Assigned"
        message={message}
        onClose={() => setMessage("")}
      />

      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          [1, 2, 3].map((item) => (
            <div
              key={item}
              className="sf-card h-28 animate-pulse bg-slate-100"
            />
          ))
        ) : inspectors.length ? (
          inspectors.map((person) => {
            const selected = inspectorFilter === person.id;
            return (
              <button
                type="button"
                key={person.id}
                onClick={() => {
                  setInspectorFilter(selected ? "all" : person.id);
                  setPage(1);
                }}
                className={`sf-card min-w-0 cursor-pointer p-5 text-left transition ${
                  selected
                    ? "border-blue-500 ring-2 ring-blue-100"
                    : "hover:border-blue-300"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-800 break-words">
                      {person.name}
                    </h2>
                    <p className="mt-1 break-all text-xs text-slate-500">
                      {person.email}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                      selected
                        ? "bg-blue-600 text-white"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {selected ? "Filtered" : "Active"}
                  </span>
                </div>
                <p className="mt-5 text-sm text-slate-500">
                  <span className="text-xl font-bold text-slate-800">
                    {person.active_jobs}
                  </span>{" "}
                  active jobs
                </p>
              </button>
            );
          })
        ) : (
          <div className="sf-card p-5 text-sm text-slate-500 sm:col-span-2 xl:col-span-4">
            No active vehicle inspectors have been created yet.
          </div>
        )}
      </section>

      <section className="sf-card mt-8 overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 p-5">
          <div>
            <h2 className="font-bold text-slate-800">Repair-job assignment</h2>
            <p className="mt-1 text-xs text-slate-500">
              Only checked-in vehicles can be assigned. Click an inspector card
              above to filter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <input
                type="checkbox"
                checked={showDelivered}
                onChange={(e) => {
                  setShowDelivered(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 accent-blue-600"
              />
              Include delivered
            </label>
            <input
              aria-label="Search repair jobs"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search job, vehicle, plate..."
              className="sf-input w-56 px-3 py-2 text-xs"
            />
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="sf-input px-3 py-2 text-xs"
            >
              <option value="all">All statuses</option>
              {Array.from(new Set(jobs.map((job) => job.status))).map(
                (item) => (
                  <option key={item} value={item}>
                    {item.replaceAll("_", " ")}
                  </option>
                ),
              )}
            </select>
            {inspectorFilter !== "all" && (
              <button
                type="button"
                onClick={() => setInspectorFilter("all")}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-bold text-blue-700"
              >
                Clear inspector
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-sm text-slate-500">
            Loading repair jobs...
          </div>
        ) : visibleJobs.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-4">Job</th>
                    <th className="p-4">Vehicle</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Check-in</th>
                    <th className="p-4">Inspector</th>
                    <th className="p-4">Hub</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleJobs.map((job) => (
                    <tr key={job.id} className="border-t border-slate-100">
                      <td className="p-4 font-bold text-slate-800">
                        {job.job_number}
                      </td>
                      <td className="p-4">
                        <div className="font-medium">
                          {job.vehicle?.make} {job.vehicle?.model}
                        </div>
                        <div className="text-xs text-slate-500">
                          {job.vehicle?.plate_number}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">
                          {job.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td className="p-4 text-xs text-slate-500">
                        {job.checked_in_at ? "Checked in" : "Pending"}
                      </td>
                      <td className="p-4">
                        <select
                          aria-label={`Assign inspector for ${job.job_number}`}
                          disabled={
                            !job.checked_in_at ||
                            savingId === job.id ||
                            !inspectors.length
                          }
                          value={job.assigned_inspector?.id || ""}
                          onChange={(event) =>
                            event.target.value &&
                            void assign(job.id, event.target.value)
                          }
                          className="sf-input min-w-44 px-3 py-2 text-xs"
                        >
                          <option value="">
                            {savingId === job.id ? "Saving..." : "Unassigned"}
                          </option>
                          {inspectors.map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-4 text-xs">
                        <Link
                          href={`/${admin ? "admin" : "advisor"}/repair-jobs/${job.id}`}
                          className="font-bold text-blue-600 hover:underline"
                        >
                          Open hub →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-xs text-slate-500">
              <span>
                Showing{" "}
                {filteredJobs.length ? (safePage - 1) * pageSize + 1 : 0}–
                {Math.min(safePage * pageSize, filteredJobs.length)} of{" "}
                {filteredJobs.length}
              </span>
              <div className="flex items-center gap-2">
                <label>
                  Rows{" "}
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value));
                      setPage(1);
                    }}
                    className="sf-input ml-1 px-2 py-1"
                  >
                    <option>{PAGE_SIZE_OPTIONS[0]}</option>
                    <option>{PAGE_SIZE_OPTIONS[1]}</option>
                    <option>{PAGE_SIZE_OPTIONS[2]}</option>
                  </select>
                </label>
                <button
                  disabled={safePage === 1}
                  onClick={() =>
                    setPage((current) =>
                      Math.max(1, Math.min(current, pageCount) - 1),
                    )
                  }
                  className="rounded border px-3 py-1.5 disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  Page {safePage} of {pageCount}
                </span>
                <button
                  disabled={safePage === pageCount}
                  onClick={() =>
                    setPage((current) =>
                      Math.min(pageCount, Math.min(current, pageCount) + 1),
                    )
                  }
                  className="rounded border px-3 py-1.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500">
            No repair jobs match the current search and status filter.
          </div>
        )}
      </section>
    </main>
  );

  if (embedded) return content;
  return (
    <StaffFrame role="advisor" active="Workshop dispatch">
      {content}
    </StaffFrame>
  );
}
