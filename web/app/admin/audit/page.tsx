"use client";

import { useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import { getErrorMessage, type AuditLog, type UserRef } from "@/lib/types";
import StaffFrame from "@/components/StaffFrame";

const resultFor = (row: AuditLog) =>
  /fail|error/i.test(`${row.action} ${row.details || ""}`)
    ? "Failed"
    : /pending|sent|request/i.test(`${row.action} ${row.details || ""}`)
      ? "Pending"
      : /deliver/i.test(`${row.action} ${row.details || ""}`)
        ? "Delivered"
        : "Success";
const resultClass = (result: string) =>
  result === "Failed"
    ? "bg-red-50 text-red-700"
    : result === "Pending"
      ? "bg-amber-50 text-amber-700"
      : result === "Delivered"
        ? "bg-emerald-50 text-emerald-700"
        : "bg-emerald-50 text-emerald-700";
const displayAction = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const exportCsv = (rows: AuditLog[]) => {
  const values = [
    ["Timestamp", "Actor", "Action", "Entity", "Result", "Details"],
    ...rows.map((row) => [
      new Date(row.created_at).toISOString(),
      row.actor?.name || row.actor_id,
      row.action,
      row.entity_type,
      resultFor(row),
      row.details || row.entity_id,
    ]),
  ];
  const csv = values
    .map((row) =>
      row
        .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = "shopflow-audit-records.csv";
  link.click();
};

export default function AuditPage() {
  const [rows, setRows] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [actor, setActor] = useState("all");
  const [action, setAction] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 7;
  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const data = await staffApi.auditLogs();
      setRows(data);
      setSelectedId((current) => current || data[0]?.id || "");
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load audit records."));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const actors = useMemo(
    () =>
      [...new Map(rows.map((row) => [row.actor_id, row.actor])).values()]
        .filter((item): item is UserRef => Boolean(item))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  );
  const actions = useMemo(
    () => [...new Set(rows.map((row) => row.action))].sort(),
    [rows],
  );
  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        const timestamp = new Date(row.created_at).getTime();
        const matchesFrom =
          !from || timestamp >= new Date(`${from}T00:00:00`).getTime();
        const matchesTo =
          !to || timestamp <= new Date(`${to}T23:59:59`).getTime();
        const haystack =
          `${row.actor?.name || ""} ${row.actor?.email || ""} ${row.actor_id || ""} ${row.action || ""} ${row.entity_type || ""} ${row.entity_id || ""} ${row.details || ""}`.toLowerCase();
        return (
          matchesFrom &&
          matchesTo &&
          (actor === "all" || row.actor_id === actor) &&
          (action === "all" || row.action === action) &&
          (!query.trim() || haystack.includes(query.toLowerCase()))
        );
      }),
    [rows, from, to, actor, action, query],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selected = filtered.find((row) => row.id === selectedId) || visible[0];
  const selectedResult = selected ? resultFor(selected) : "Success";

  return (
    <StaffFrame role="admin" active="Audit log">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A09 / owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Audit records
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Owner-only access · Read-only event history with actor, entity and
              outcome.
            </p>
          </div>
          <button
            type="button"
            disabled={!filtered.length}
            onClick={() => exportCsv(filtered)}
            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-50"
          >
            ↓ Export CSV
          </button>
        </div>
        <div className="mt-6 rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-700">
          Restricted to Owner / admin. Events are append-only and retained by
          the shop audit policy. There are no edit or delete controls for audit
          records.
        </div>
        {error && (
          <div className="mt-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
            <button
              type="button"
              onClick={load}
              className="ml-3 font-bold underline"
            >
              Try again
            </button>
          </div>
        )}
        <section className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-bold text-slate-500">
            DATE FROM
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-500">
            DATE TO
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-500">
            ACTOR
            <select
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">All actors</option>
              {actors.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            ACTION / RESULT
            <select
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">All events</option>
              {actions.map((value) => (
                <option key={value} value={value}>
                  {displayAction(value)}
                </option>
              ))}
            </select>
          </label>
        </section>
        <label className="mt-3 block max-w-[360px] text-xs font-bold text-slate-500">
          ENTITY SEARCH
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Job, user, estimate or AP ID"
            className="sf-input mt-2 w-full p-3 text-sm"
          />
        </label>
        <section className="sf-card mt-5 overflow-hidden">
          <div className="p-5">
            <h2 className="text-base font-bold">Chronological event log</h2>
            <p className="mt-1 text-xs text-slate-500">
              Newest first · {filtered.length} matching events · Asia/Manila
              (UTC+08:00)
            </p>
          </div>
          <div className="hidden grid-cols-[160px_1fr_1.3fr_1fr_100px] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-500 md:grid">
            <span>TIMESTAMP</span>
            <span>ACTOR</span>
            <span>ACTION</span>
            <span>ENTITY</span>
            <span>RESULT</span>
          </div>
          {loading ? (
            <div className="p-8 text-sm text-slate-500">
              Loading audit records...
            </div>
          ) : visible.length === 0 ? (
            <div className="p-8 text-sm text-slate-500">
              No matching audit events found.
            </div>
          ) : (
            visible.map((row) => {
              const result = resultFor(row);
              return (
                <button
                  type="button"
                  onClick={() => setSelectedId(row.id)}
                  className={`grid w-full grid-cols-1 gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs md:grid-cols-[160px_1fr_1.3fr_1fr_100px] md:items-center ${selected?.id === row.id ? "bg-blue-50" : "bg-white"} hover:bg-blue-50`}
                  key={row.id}
                >
                  <span className="font-bold text-blue-600">
                    {new Date(row.created_at).toLocaleDateString()}
                    <small className="mt-1 block">
                      {new Date(row.created_at).toLocaleTimeString()}
                    </small>
                  </span>
                  <span>{row.actor?.name || "System"}</span>
                  <span className="font-semibold">
                    {displayAction(row.action)}
                  </span>
                  <span>
                    {row.entity_type} · {row.entity_id}
                  </span>
                  <span className={`sf-status ${resultClass(result)}`}>
                    {result}
                  </span>
                </button>
              );
            })
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
            <span className="text-slate-500">
              Showing {filtered.length ? (safePage - 1) * pageSize + 1 : 0}–
              {Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((value) => Math.max(1, Math.min(value, pageCount) - 1))}
                className="rounded border bg-white px-3 py-1.5 font-bold disabled:opacity-40"
              >
                Previous
              </button>
              <span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">
                {safePage} / {pageCount}
              </span>
              <button
                type="button"
                disabled={safePage >= pageCount}
                onClick={() => setPage((value) => Math.min(pageCount, Math.min(value, pageCount) + 1))}
                className="rounded border bg-white px-3 py-1.5 font-bold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>
        {selected && (
          <section className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_1fr]">
            <div className="sf-card p-5">
              <h2 className="text-base font-bold">
                Selected event · {displayAction(selected.action)}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {selected.id} · {new Date(selected.created_at).toLocaleString()}
              </p>
              <div className="mt-5 space-y-4 text-xs">
                <Line
                  label="Actor"
                  value={`${selected.actor?.name || "System"}${selected.actor?.role ? ` · ${selected.actor.role}` : ""}`}
                />
                <Line
                  label="Entity"
                  value={`${selected.entity_type} · ${selected.entity_id}`}
                />
                <Line
                  label="Action"
                  value={`${displayAction(selected.action)} · ${selectedResult}`}
                />
                <div className="rounded-lg bg-slate-50 p-4">
                  <div className="text-xs font-bold text-slate-500">
                    RECORDED DETAILS
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-slate-700">
                    {selected.details ||
                      "No additional details were recorded for this event."}
                  </p>
                </div>
              </div>
            </div>
            <div className="space-y-5">
              <div className="sf-card p-5">
                <h2 className="text-base font-bold">Retention & access</h2>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  Audit records are read-only. The source event remains
                  available for operational review and is not changed when
                  related records are edited.
                </p>
                <div className="mt-4 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                  Only authenticated administrators can access this screen.
                </div>
              </div>
              <div className="sf-card p-5">
                <h2 className="text-base font-bold">Event outcome</h2>
                <div
                  className={`mt-4 inline-flex sf-status ${resultClass(selectedResult)}`}
                >
                  {selectedResult}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  Outcome is inferred from the recorded action and details
                  because the current audit schema stores the event payload
                  without a separate result column.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </StaffFrame>
  );
}
function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <span className="w-20 text-slate-500">{label}</span>
      <b className="text-slate-800">{value}</b>
    </div>
  );
}
