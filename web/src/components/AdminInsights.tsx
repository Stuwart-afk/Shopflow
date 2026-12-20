"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import StaffFrame from "@/components/StaffFrame";
import api from "@/lib/api";
import { getErrorMessage } from "@/lib/types";
import { shopDate } from "@/lib/advisor";
import { download, human, stamp } from "@/lib/adminExport";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
type Visit = {
  id: string;
  at: string;
  plate: string;
  services: string;
  status: string;
  job?: string;
};
type Row = {
  id: string;
  number: string;
  status: string;
  mechanic?: string;
  plate: string;
  created: string;
  arrival: string;
  start: string;
  ready: string;
  done: string;
  delivery: string;
  approved: number;
  deliveredValue: number;
  qc: { attempt_number: number; outcome: string; submitted_at: string }[];
};
type Metrics = {
  conflicts: { id: string; plate: string; reason: string }[];
  team: {
    id: string;
    name: string;
    role: string;
    is_active: boolean;
    load: number;
    progress: number;
    held: number;
    deliveries: number;
    finished: number;
    failures: number;
  }[];
  services: { id: string; name: string }[];
  requests: Record<string, number> | null;
  reschedules: number;
  undated: number;
  trend: {
    day: string;
    bookings: number;
    repairs: number;
    deliveries: number;
  }[];
  schedule: Visit[];
  attention: { id: string; label: string; reason: string }[];
  visits: Visit[];
  rows: Row[];
  snapshot: Record<string, number>;
  totals: Record<string, number>;
  times: Record<
    string,
    { n: number; excluded: number; mean: number | null; median: number | null }
  >;
};
const money = (n: number) => "₱" + n.toLocaleString("en-PH"),
  rate = (n: number, d: number) => (d ? Math.round((100 * n) / d) + "%" : "—"),
  hours = (v: number | null) =>
    v === null
      ? "—"
      : v < 1
        ? v > 0 && v < 1 / 60
          ? "<1 min"
          : Math.round(v * 60) + " min"
        : v.toFixed(1) + " h";
const card = "sf-card min-w-0 p-4 sm:p-5 break-inside-avoid";
function Tiles({ items }: { items: [string, string | number, string][] }) {
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {items.map(([label, value, hint]) => (
        <div key={label} className={card}>
          <h3 className="text-sm font-bold text-slate-600">{label}</h3>
          <strong className="block my-2 text-xl lg:text-2xl tracking-tight tabular-nums text-slate-950 [overflow-wrap:anywhere]">
            {value}
          </strong>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
      ))}
    </div>
  );
}
function Trend({ rows }: { rows: Metrics["trend"] }) {
  const max = Math.max(
    1,
    ...rows.flatMap((r) => [r.bookings, r.repairs, r.deliveries]),
  );
  return (
    <section className={card}>
      <h2 className="font-bold">Daily activity</h2>
      <div className="flex flex-wrap gap-3 mt-1 text-xs font-bold">
        <span className="text-blue-700">● Appointments</span>
        <span className="text-teal-700">● Repairs finished</span>
        <span className="text-indigo-600">● Delivered</span>
      </div>
      {!rows.length ? (
        <p className="text-sm text-slate-500 py-8">
          No activity in this period.
        </p>
      ) : (
        <div className="flex overflow-x-auto gap-3 pt-4 pb-2">
          {rows.map((r) => (
            <div key={r.day} className="min-w-16 flex-1 text-center">
              <div className="flex gap-1 h-36 items-end justify-center border-b border-slate-200">
                {[r.bookings, r.repairs, r.deliveries].map((n, i) => (
                  <div
                    key={i}
                    className={
                      "rounded-t w-4 relative " +
                      ["bg-blue-600", "bg-teal-600", "bg-indigo-500"][i]
                    }
                    style={{ height: (120 * n) / max }}
                  >
                    <span className="absolute -top-4 inset-x-0 text-[10px]">
                      {n || ""}
                    </span>
                  </div>
                ))}
              </div>
              <small className="text-xs text-slate-500">{r.day.slice(5)}</small>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500 mt-2">
        Active dates only · month and day
      </p>
    </section>
  );
}
const statuses = [
  "received",
  "inspection",
  "awaiting_approval",
  "scheduled",
  "in_progress",
  "on_hold",
  "completed_for_quality_check",
  "quality_check",
  "ready_for_pickup",
  "delivered",
  "cancelled",
];
const tabs = ["Overview", "Appointments", "Repairs", "Mechanics", "Quality"];
function reportTable(d: Metrics, tab: string): unknown[][] {
  if (tab === "Appointments")
    return [
      ["Appointment", "Scheduled", "Plate", "Services", "Status"],
      ...d.visits.map((v) => [
        v.id,
        stamp(v.at),
        v.plate,
        v.services,
        human(v.status),
      ]),
    ];
  if (tab === "Mechanics")
    return [
      ["Mechanic", "Repairs finished", "Delivered", "Failed checks"],
      ...d.team
        .filter((s) => s.finished || s.deliveries || s.failures)
        .map((s) => [s.name, s.finished, s.deliveries, s.failures]),
    ];
  if (tab === "Quality")
    return [
      ["Job", "Plate", "Attempt", "Submitted", "Outcome"],
      ...d.rows.flatMap((r) =>
        r.qc.map((q) => [
          r.number,
          r.plate,
          q.attempt_number,
          stamp(q.submitted_at),
          q.outcome,
        ]),
      ),
    ];
  return [
    [
      "Job",
      "Plate",
      "Current stage",
      "Mechanic",
      "Opened",
      "Checked in",
      "Started",
      "Repair finished",
      "Ready",
      "Delivered",
      "Approved PHP",
      "Delivered PHP",
    ],
    ...d.rows.map((r) => [
      r.number,
      r.plate,
      human(r.status),
      r.mechanic,
      stamp(r.created),
      stamp(r.arrival),
      stamp(r.start),
      stamp(r.done),
      stamp(r.ready),
      stamp(r.delivery),
      r.approved,
      r.deliveredValue,
    ]),
  ];
}
function Report({ d, tab }: { d: Metrics; tab: string }) {
  const [headers, ...rows] = reportTable(d, tab),
    t = d.totals;
  const count = (s: string) => d.visits.filter((v) => v.status === s).length;
  const missed = count("no_show"),
    completed = count("completed"),
    cancelled = count("cancelled");
  return (
    <>
      {tab === "Repairs" && (
        <Tiles
          items={[
            ["Jobs opened", t.created, "By creation date"],
            ["Work finished", t.finished, "Latest work submission"],
            ["Delivered", t.delivered, "By delivery date"],
            ["Service value", money(t.deliveredValue), "Delivered scope"],
          ]}
        />
      )}
      {(tab === "Overview" || tab === "Appointments") && (
        <Tiles
          items={[
            ["Appointments", t.bookings, completed + " completed"],
            [
              "No-shows",
              rate(missed, t.bookings),
              missed + " missed out of " + t.bookings + " scheduled",
            ],
            [
              "Cancelled",
              cancelled,
              t.bookings -
                completed -
                missed -
                cancelled -
                count("expired") +
                " remaining · " +
                count("expired") +
                " expired",
            ],
            ["Reschedules", d.reschedules, "Recorded change events"],
          ]}
        />
      )}
      {(tab === "Overview" || tab === "Quality") && (
        <Tiles
          items={[
            [
              "Rework rate",
              rate(t.failed, t.checks),
              t.failed + " failed of " + t.checks + " submitted checks",
            ],
            [
              "First pass",
              rate(t.passed, t.first),
              t.passed + " passed of " + t.first + " first checks",
            ],
            ["Repeat checks", t.checks - t.first, "Attempts after the first"],
            ["Passed checks", t.checks - t.failed, "Includes repeat passes"],
          ]}
        />
      )}
      {(tab === "Overview" || tab === "Repairs") && (
        <section className={card}>
          <h2 className="font-bold">Elapsed service time</h2>
          <div className="grid sm:grid-cols-3 gap-4 mt-4">
            {["workshop", "repair", "cycle"].map((k, i) => {
              const v = d.times[k];
              return (
                <div key={k} className="border-l-2 border-blue-500 pl-3">
                  <b className="text-sm">
                    {
                      [
                        "Check-in → ready",
                        "Start → work finished",
                        "Check-in → delivery",
                      ][i]
                    }
                  </b>
                  <p className="text-sm my-1">
                    {hours(v.mean)} average · {hours(v.median)} median
                  </p>
                  <small>
                    {v.n} timed · {v.excluded} excluded
                  </small>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 mt-4">
            Each duration uses its end date and includes waiting time. Missing
            or reversed timestamps are excluded. {d.undated} delivered records
            across all dates have no delivery timestamp and cannot be placed in
            a period.
          </p>
        </section>
      )}
      <section className={card}>
        <h2 className="font-bold mb-2">
          {tab === "Overview" ? "Repair activity" : tab} · {rows.length}
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Manila time. Appointments use scheduled dates. Job milestones,
          decisions and checks use their own event dates. Status and mechanic
          reflect current assignments. Approved values include authorized items
          only. Delivered value uses the approved scope of delivered jobs.
          Neither measures payments.
        </p>
        <div className="overflow-auto max-h-[32rem] print:max-h-none print:overflow-visible">
          <table className="text-left text-xs w-full print:table-fixed print:text-[8px] print:break-words">
            <thead className="sticky top-0 bg-slate-100">
              <tr>
                {headers.map((h) => (
                  <th key={String(h)} className="p-3 print:p-1">
                    {String(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr className="border-b border-slate-100" key={i}>
                  {row.map((cell, j) => (
                    <td
                      className="p-3 print:p-1 whitespace-nowrap print:whitespace-normal"
                      key={j}
                    >
                      {String(cell ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p className="py-5 text-sm">No matching activity.</p>
          )}
        </div>
      </section>
    </>
  );
}
function Live({ d }: { d: Metrics }) {
  const team = d.team.filter((s) => s.is_active && s.role === "mechanic"),
    max = Math.max(1, ...team.map((s) => s.load));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card}>
        <h2 className="font-bold mb-3">Needs your attention</h2>
        <div className="max-h-80 overflow-auto">
          {d.conflicts.map((c) => (
            <Link
              key={c.id}
              className="block py-3 text-sm text-amber-900"
              href={"/admin/appointments?id=" + c.id}
            >
              {c.plate} · {c.reason} →
            </Link>
          ))}
          {Object.entries(d.requests || {})
            .filter(([, n]) => n)
            .map(([label, n]) => (
              <Link
                key={label}
                href={"/admin/" + label.toLowerCase() + "?requests=1"}
                className="block rounded-lg p-3 bg-amber-50 text-sm font-bold text-amber-900"
              >
                {label} · {n} archive requests →
              </Link>
            ))}
          {d.attention.map((j) => (
            <Link
              className="block border-b border-slate-100 py-3 text-sm hover:text-blue-700"
              key={j.id}
              href={"/admin/repair-jobs/" + j.id}
            >
              <b>{j.label} →</b>
              <p className="text-amber-800">{j.reason}</p>
            </Link>
          ))}
          {!d.conflicts.length &&
            !d.attention.length &&
            !Object.values(d.requests || {}).some(Boolean) && (
              <p className="text-sm text-slate-500">
                No flagged repairs or archive requests.
              </p>
            )}
        </div>
      </section>
      <section className={card}>
        <h2 className="font-bold">Mechanic workload</h2>
        <p className="text-xs text-slate-500 mt-1">
          Assigned repairs including scheduled work and holds
        </p>
        {team.map((s) => (
          <div className="mt-4 text-sm" key={s.id}>
            <b>{s.name}</b>
            <p className="text-xs mb-1">
              {s.load} assigned · {s.progress} working · {s.held} held
            </p>
            <div className="h-2 rounded bg-slate-100">
              <div
                style={{ width: (100 * s.load) / max + "%" }}
                className="bg-blue-600 rounded h-full"
              />
            </div>
          </div>
        ))}
        {!team.length && <p className="text-sm mt-3">No active mechanics.</p>}
      </section>
      <Trend rows={d.trend} />
      <section className={card}>
        <h2 className="font-bold">Today’s schedule</h2>
        <div className="max-h-72 overflow-auto">
          {d.schedule.map((v) => (
            <Link
              className="block text-sm py-3 border-b border-slate-100 hover:text-blue-700"
              key={v.id}
              href={
                v.job
                  ? "/admin/repair-jobs/" + v.job
                  : "/admin/appointments?id=" + v.id
              }
            >
              <strong>
                {v.plate} · {stamp(v.at)}
              </strong>
              <p>
                {v.services} · {v.status}
              </p>
            </Link>
          ))}
          {!d.schedule.length && (
            <p className="my-4 text-sm">No upcoming arrivals for today.</p>
          )}
        </div>
        <Link
          href="/admin/appointments"
          className="inline-block mt-4 text-blue-700 text-sm font-bold"
        >
          Open calendar →
        </Link>
      </section>
    </div>
  );
}
export default function AdminInsights({ live = false }: { live?: boolean }) {
  const [ready, loaded] = useState(false);
  const [q, set] = useState({
      from: "",
      to: "",
      status: "",
      mechanic: "",
      service: "",
    }),
    [data, show] = useState<Metrics>(),
    [error, fail] = useState(""),
    [version, reload] = useState(0),
    [tab, choose] = useState("Overview");
  useEffect(() => {
    const id = setTimeout(
      () =>
        set((prev) => ({
          ...prev,
          from: shopDate(new Date(Date.now() - 29 * 86400000)),
          to: shopDate(),
        })),
      0,
    );
    return () => clearTimeout(id);
  }, []);
  const connected = useRealtimeSync(
    () => reload((v) => v + 1),
    ["appointments", "repair_jobs", "estimates", "users", "settings"],
  );
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(async () => {
      fail("");
      try {
        const result = await api.get<Metrics>("/admin/analytics", {
          params: { ...q, view: live ? "dashboard" : "report" },
          signal: controller.signal,
        });
        show(result.data);
        loaded(true);
      } catch (e) {
        if (!controller.signal.aborted)
          fail(getErrorMessage(e, "Could not load workshop performance."));
      }
    }, 120);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [q, live, version]);
  const t = data?.totals,
    s = data?.snapshot;
  function edit(k: string, v: string) {
    loaded(false);
    set({ ...q, [k]: v });
  }
  function exportReport(d: Metrics) {
    download("shopflow-" + q.from + "-" + q.to, [
      [q.from, q.to, "Manila", q.status, q.mechanic, q.service],
      ...Object.entries(d.totals),
      ["Recorded reschedules", d.reschedules],
      ["Undated deliveries", d.undated],
      ["Time", "Mean hours", "Median hours", "Timed", "Excluded"],
      ...Object.entries(d.times).map(([k, v]) => [
        k,
        v.mean,
        v.median,
        v.n,
        v.excluded,
      ]),
      ...tabs.slice(1).flatMap((name) => [[], [name], ...reportTable(d, name)]),
    ]);
  }
  return (
    <StaffFrame role="admin" active={live ? "Overview" : "Reports & analytics"}>
      <main className="sf-page max-w-[1500px] mx-auto p-4 sm:p-6 lg:p-8 space-y-5">
        <div className="flex items-center flex-wrap gap-3">
          <div className="mr-auto">
            <p className="sf-kicker">
              ShopFlow · {live ? "Workshop overview" : "Performance"}{" "}
              {connected && " · Live"}
            </p>
            <h1 className="mt-2 font-bold text-2xl sm:text-3xl tracking-tight">
              {live ? "Workshop performance" : "Reports & analytics"}
            </h1>
          </div>
          {live ? (
            <Link
              className="sf-primary py-3 px-4 text-sm rounded-xl font-bold"
              href="/admin/operations"
            >
              Open workshop →
            </Link>
          ) : (
            <>
              <button
                className="border rounded-xl bg-white p-3 font-bold text-sm print:hidden"
                disabled={!ready || !!error}
                onClick={() => window.print()}
              >
                Print report
              </button>
              <button
                disabled={!data || !ready || !!error}
                className="sf-primary p-3 text-sm rounded-xl font-bold print:hidden"
                onClick={() => data && exportReport(data)}
              >
                Export CSV
              </button>
            </>
          )}
        </div>
        {live && s && data && (
          <>
            <h2 className="font-bold">Workshop now</h2>
            <Tiles
              items={[
                [
                  "Today’s schedule",
                  data.schedule.length,
                  "Requested and confirmed",
                ],
                ["In the shop", s.inside, s.waiting + " awaiting approval"],
                ["Repairing", s.progress, s.held + " on hold"],
                ["Ready for pickup", s.ready, "Awaiting handover"],
              ]}
            />
          </>
        )}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3 items-end">
          <h2 className="font-bold mr-auto py-2 col-span-2">
            Reporting period
          </h2>
          {(["from", "to"] as const).map((k) => (
            <label key={k} className="text-xs capitalize font-bold min-w-0">
              {k}
              <input
                className="sf-input block p-2 mt-1 w-full sm:w-auto min-w-0 max-w-full"
                type="date"
                required
                value={q[k]}
                onChange={(e) => edit(k, e.target.value)}
              />
            </label>
          ))}
          {!live &&
            (["status", "mechanic", "service"] as const).map((k) => (
              <label
                key={k}
                className={
                  "text-xs font-bold capitalize min-w-0 " +
                  (k === "service" ? "col-span-2" : "")
                }
              >
                {k}
                <select
                  className="sf-input block p-2 mt-1 w-full max-w-full sm:max-w-48"
                  value={q[k]}
                  onChange={(e) => edit(k, e.target.value)}
                >
                  <option value="">All</option>
                  {(k === "status"
                    ? statuses.map((id) => ({ id, name: human(id) }))
                    : k === "service"
                      ? data?.services
                      : data?.team
                  )?.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
        </div>
        {error ? (
          <p role="alert" className="bg-amber-50 p-4 rounded-xl text-sm">
            {error} <button onClick={() => reload((v) => v + 1)}>Retry</button>
          </p>
        ) : ready && data && t ? (
          <>
            <Tiles
              items={[
                [
                  "Delivered",
                  t.delivered,
                  money(t.deliveredValue) + " in service value",
                ],
                [
                  "Avg. turnaround",
                  hours(data.times.workshop.mean),
                  "Check-in to ready",
                ],
                [
                  "Approval rate",
                  rate(t.accepted, t.decisions),
                  t.accepted + " of " + t.decisions + " items",
                ],
                [
                  "Approved value",
                  money(t.approved),
                  "Authorized service items",
                ],
              ]}
            />
            {live ? (
              <Live d={data} />
            ) : (
              <>
                <div className="flex gap-2 flex-wrap print:hidden">
                  {tabs.map((k) => (
                    <button
                      aria-pressed={k === tab}
                      key={k}
                      className="text-sm font-bold px-4 py-2.5 rounded-xl border border-slate-200 bg-white aria-pressed:bg-slate-900 aria-pressed:text-white"
                      onClick={() => choose(k)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                {tab === "Overview" && <Trend rows={data.trend} />}
                <Report d={data} tab={tab} />
              </>
            )}
          </>
        ) : (
          <p role="status">Loading performance…</p>
        )}
      </main>
    </StaffFrame>
  );
}
