"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { AuditLog, getErrorMessage } from "@/lib/types";
import StaffFrame from "@/components/StaffFrame";
import { download, human, stamp } from "@/lib/adminExport";

type Page = { page: number; size: number; total: number; rows: AuditLog[] };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_NUM_RE = /SF-\d{4}-\d+/i;

function titleCase(text: string) {
  const value = human(text || "").trim();
  return value ? value[0].toUpperCase() + value.slice(1) : "";
}

function initials(name?: string | null) {
  const parts = String(name || "")
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!parts.length) return "SY";
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function shortId(id?: string | null) {
  if (!id) return "—";
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function isUuid(value: unknown): boolean {
  return typeof value === "string" && UUID_RE.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDetails(text?: string | null): {
  parsed: Record<string, unknown> | null;
  raw: unknown;
} {
  if (!text) return { parsed: null, raw: null };
  try {
    const value: unknown = JSON.parse(text);
    return { parsed: isRecord(value) ? value : null, raw: value };
  } catch {
    return { parsed: null, raw: text };
  }
}

function classifyEvent(
  action: string,
  entityType: string,
): { label: string; badgeClass: string } {
  const key = `${action} ${entityType}`.toLowerCase();
  if (key.includes("delivered") || key.includes("delivery")) {
    return { label: "Delivery", badgeClass: "bg-[#e8f7f0] text-[#16805d]" };
  }
  if (key.includes("fail") || key.includes("cancel") || key.includes("reject")) {
    return { label: "Quality", badgeClass: "bg-[#fef2f2] text-[#b91c1c]" };
  }
  if (key.includes("quality") || key.includes("inspection")) {
    return { label: "Quality", badgeClass: "bg-[#eaf0ff] text-[#245ff2]" };
  }
  if (key.includes("user") || key.includes("staff") || key.includes("access")) {
    return { label: "Access", badgeClass: "bg-[#fff7df] text-[#a16207]" };
  }
  if (key.includes("estimate")) {
    return { label: "Estimates", badgeClass: "bg-[#eaf0ff] text-[#245ff2]" };
  }
  if (key.includes("catalog") || key.includes("service") || key.includes("part")) {
    return { label: "Catalog", badgeClass: "bg-[#eaf0ff] text-[#245ff2]" };
  }
  if (key.includes("appointment") || key.includes("calendar")) {
    return { label: "Schedule", badgeClass: "bg-[#fff7df] text-[#a16207]" };
  }
  if (key.includes("customer") || key.includes("walk_in")) {
    return { label: "Customer", badgeClass: "bg-slate-100 text-slate-700" };
  }
  return {
    label: titleCase(entityType || "Event"),
    badgeClass: "bg-slate-100 text-slate-700",
  };
}

function extractRef(r: AuditLog, parsed: Record<string, unknown> | null) {
  if (parsed) {
    if (typeof parsed.job_number === "string" && parsed.job_number.trim()) {
      return parsed.job_number.trim();
    }
    if (typeof parsed.plate_number === "string" && parsed.plate_number.trim()) {
      return parsed.plate_number.trim();
    }
    if (typeof parsed.part_number === "string" && parsed.part_number.trim()) {
      return parsed.part_number.trim();
    }
    if (typeof parsed.email === "string" && parsed.email.trim()) {
      return parsed.email.trim();
    }
    const after = isRecord(parsed.after) ? parsed.after : null;
    if (after && typeof after.part_number === "string" && after.part_number) {
      return after.part_number;
    }
  }
  if (r.details) {
    const match = JOB_NUM_RE.exec(r.details);
    if (match) return match[0].toUpperCase();
  }
  if (r.entity_id && !isUuid(r.entity_id) && r.entity_id.length <= 24) {
    return r.entity_id;
  }
  return "";
}

function formatScalar(value: unknown, key = ""): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") {
    if (key === "is_active") return value ? "Active" : "Inactive";
    return value ? "Yes" : "No";
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return stamp(value);
    if (value.includes("_") && !value.includes("@") && !isUuid(value)) {
      return titleCase(value);
    }
    return value;
  }
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function summarizeEvent(
  r: AuditLog,
  parsed: Record<string, unknown> | null,
  raw: unknown,
) {
  if (!r.details) return "No additional details recorded";
  if (!parsed) return typeof raw === "string" ? raw : "View event details";

  if (r.action === "vehicle_delivered") {
    const recipient = parsed.recipient_type
      ? titleCase(String(parsed.recipient_type)).toLowerCase()
      : "recipient";
    const method = parsed.identity_verification_method
      ? titleCase(String(parsed.identity_verification_method))
      : "";
    const verified = parsed.identity_verified === true ? " & verified" : "";
    return `Released to ${recipient}${method ? ` · ${method}${verified}` : ""}`;
  }

  if (parsed.before !== undefined && parsed.after !== undefined) {
    if (isRecord(parsed.after) && Array.isArray(parsed.after.hours)) {
      const closedCount = Array.isArray(parsed.after.closed)
        ? parsed.after.closed.length
        : 0;
      return `Published weekly hours and ${closedCount} special closure${closedCount === 1 ? "" : "s"}`;
    }
    if (isRecord(parsed.before) && isRecord(parsed.after)) {
      const keys = Array.from(
        new Set([...Object.keys(parsed.before), ...Object.keys(parsed.after)]),
      ).filter(
        (k) =>
          k !== "id" &&
          k !== "created_at" &&
          k !== "updated_at" &&
          JSON.stringify(parsed.before && isRecord(parsed.before) ? parsed.before[k] : undefined) !==
            JSON.stringify(parsed.after && isRecord(parsed.after) ? parsed.after[k] : undefined),
      );
      if (keys.length) {
        const preview = keys
          .slice(0, 2)
          .map((k) => {
            const b = (parsed.before as Record<string, unknown>)[k];
            const a = (parsed.after as Record<string, unknown>)[k];
            return `${titleCase(k)}: ${formatScalar(b, k)} → ${formatScalar(a, k)}`;
          })
          .join(" · ");
        return keys.length > 2 ? `${preview} · +${keys.length - 2} more` : preview;
      }
      return "Updated record fields";
    }
    return `${formatScalar(parsed.before)} → ${formatScalar(parsed.after)}`;
  }

  if (parsed.new_status) {
    return `${titleCase(String(parsed.old_status || "Created"))} → ${titleCase(String(parsed.new_status))}`;
  }

  if (parsed.outcome && parsed.attempt_number !== undefined) {
    const reason = parsed.reason ? ` · ${String(parsed.reason)}` : "";
    return `Attempt #${String(parsed.attempt_number)} ${String(parsed.outcome)}${reason}`;
  }

  if (parsed.revision_number !== undefined && parsed.total_amount !== undefined) {
    return `Statement #${String(parsed.revision_number)} · Total ₱${Number(parsed.total_amount).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  if (typeof parsed.reason === "string" && parsed.reason.trim()) {
    return parsed.reason.trim();
  }
  if (typeof parsed.note === "string" && parsed.note.trim()) {
    return parsed.note.trim();
  }

  const parts = Object.entries(parsed)
    .filter(([k, v]) => !k.endsWith("_id") && k !== "id" && v !== null && v !== undefined && !isUuid(v))
    .slice(0, 3)
    .map(([k, v]) => `${titleCase(k)}: ${formatScalar(v, k)}`);
  return parts.length ? parts.join(" · ") : "Click Inspect to view event details";
}

function buildSentence(
  r: AuditLog,
  parsed: Record<string, unknown> | null,
  summary: string,
) {
  const actor = r.actor?.name || "System";
  const ref = extractRef(r, parsed);
  if (r.action === "vehicle_delivered" && parsed) {
    const recipient = parsed.recipient_type
      ? titleCase(String(parsed.recipient_type)).toLowerCase()
      : "the recipient";
    const method = parsed.identity_verification_method
      ? titleCase(String(parsed.identity_verification_method)).toLowerCase()
      : "identity verification";
    return `${actor} completed vehicle release${ref ? ` for job ${ref}` : ""} to the ${recipient} (${method}).`;
  }
  return `${actor} performed "${titleCase(r.action)}"${ref ? ` on ${ref}` : ""} — ${summary}.`;
}

function resolveJumpLink(
  r: AuditLog,
  parsed: Record<string, unknown> | null,
  refLabel: string,
): { href: string; label: string } | null {
  const jobId =
    parsed && typeof parsed.repair_job_id === "string" && isUuid(parsed.repair_job_id)
      ? parsed.repair_job_id
      : r.entity_type === "repair_job" && isUuid(r.entity_id)
        ? r.entity_id
        : null;
  if (jobId) {
    return {
      href: `/admin/repair-jobs/${jobId}`,
      label: refLabel && JOB_NUM_RE.test(refLabel) ? `Open repair job ${refLabel} →` : "Open repair job →",
    };
  }
  if (r.entity_type === "user") {
    return { href: "/admin/users", label: "Open Users & roles →" };
  }
  if (r.entity_type === "service" || r.entity_type === "part" || r.entity_type === "service_category") {
    return { href: "/admin/services", label: "Open Catalog & pricing →" };
  }
  if (r.entity_type === "customer" && isUuid(r.entity_id)) {
    return { href: `/admin/customers/${r.entity_id}`, label: "Open customer profile →" };
  }
  if (r.entity_type === "vehicle" && isUuid(r.entity_id)) {
    return { href: `/admin/vehicles/${r.entity_id}`, label: "Open vehicle profile →" };
  }
  if (r.entity_type === "calendar") {
    return { href: "/admin/settings", label: "Open Shop settings →" };
  }
  if (r.entity_type === "appointment") {
    return { href: "/admin/appointments", label: "Open Appointments →" };
  }
  return null;
}

const initial = {
  search: "",
  actor: "",
  action: "",
  entity: "",
  from: "",
  to: "",
};
export default function Audit() {
  const [filters, set] = useState(initial),
    [page, go] = useState(1),
    [data, show] = useState<Page>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [refresh, reload] = useState(0),
    [selected, setSelected] = useState<AuditLog | null>(null),
    [copiedKey, setCopiedKey] = useState("");

  const copyValue = (key: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
  };

  useEffect(() => {
    if (!copiedKey) return;
    const timer = setTimeout(() => setCopiedKey(""), 1800);
    return () => clearTimeout(timer);
  }, [copiedKey]);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);
  useEffect(() => {
    const term = new URLSearchParams(location.search).get("search");
    if (term) {
      const t = setTimeout(() => set({ ...initial, search: term }), 0);
      return () => clearTimeout(t);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(async () => {
      fail("");
      show(undefined);
      try {
        const res = await api.get<Page>("/audit-logs", {
          params: { ...filters, page },
          signal: controller.signal,
        });
        show(res.data);
      } catch (e) {
        if (!controller.signal.aborted)
          fail(getErrorMessage(e, "Could not load audit history."));
      }
    }, 240);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [filters, page, refresh]);
  async function exportAll() {
    wait(true);
    try {
      const { data } = await api.get<Page>("/audit-logs", {
        params: { ...filters, export: "csv" },
        timeout: 60000,
      });
      download("shopflow-audit", [
        [
          "Time (Manila)",
          "Actor",
          "Actor ID",
          "Action",
          "Entity",
          "Record",
          "Details",
          "Event ID",
        ],
        ...data.rows.map((r) => [
          stamp(r.created_at),
          r.actor?.name,
          r.actor_id,
          r.action,
          r.entity_type,
          r.entity_id,
          r.details,
          r.id,
        ]),
      ]);
    } catch (e) {
      fail(getErrorMessage(e, "Export failed."));
    } finally {
      wait(false);
    }
  }
  return (
    <StaffFrame role="admin" active="Audit log">
      <main className="sf-page mx-auto max-w-7xl p-4 lg:p-8">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="mr-auto">
            <p className="sf-kicker">Administration · Read only</p>
            <h1 className="text-3xl font-bold my-2">Audit log</h1>
            <p className="text-sm text-slate-500">
              Review decisions, account access and workshop changes. Times in
              Manila.
            </p>
          </div>
          <button
            className="sf-primary px-4 py-3 rounded-xl text-sm font-bold"
            disabled={busy || !data?.total}
            onClick={exportAll}
          >
            {busy ? "Preparing…" : "Export all matches"}
          </button>
        </div>
        <section className="sf-card p-4 my-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(initial) as (keyof typeof initial)[]).map((k) => (
            <label className="text-xs font-bold capitalize min-w-0" key={k}>
              {k === "search" ? "Record ID or detail" : k}
              <input
                className="sf-input w-full p-2 mt-2 font-normal"
                type={["from", "to"].includes(k) ? "date" : "search"}
                value={filters[k]}
                onChange={(e) => {
                  go(1);
                  set({ ...filters, [k]: e.target.value });
                }}
              />
            </label>
          ))}
          <div className="flex gap-4 text-blue-700 text-sm font-bold">
            <button
              onClick={() => {
                set(initial);
                go(1);
              }}
            >
              Reset filters
            </button>
            <button onClick={() => reload((n) => n + 1)}>Refresh</button>
          </div>
        </section>
        {error && <p role="alert">{error}</p>}
        {data ? (
          <section className="sf-card p-4">
            <div className="flex gap-4 flex-wrap items-center text-sm mb-3">
              <strong className="mr-auto">
                {data.total} events · Page {page} of{" "}
                {Math.ceil(data.total / data.size) || 1}
              </strong>
              <button
                className="disabled:opacity-40 p-2"
                disabled={page === 1}
                onClick={() => go(page - 1)}
              >
                Previous
              </button>
              <button
                className="disabled:opacity-40 p-2"
                disabled={page * data.size >= data.total}
                onClick={() => go(page + 1)}
              >
                Next
              </button>
            </div>
            {!data.total && (
              <p className="p-6 text-center">No events match these filters.</p>
            )}
            <div className="divide-y divide-[#eef3f8] border-t border-[#dfe7f0] -mx-4 -mb-4">
              {data.rows.map((r) => {
                const { parsed, raw } = parseDetails(r.details);
                const category = classifyEvent(r.action, r.entity_type);
                const refLabel = extractRef(r, parsed);
                const summary = summarizeEvent(r, parsed, raw);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelected(r)}
                    className="w-full text-left px-4 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 bg-white hover:bg-[#f6f9fc] transition focus:outline-none focus:bg-[#f6f9fc]"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${category.badgeClass}`}
                        >
                          {category.label}
                        </span>
                        <span className="font-bold text-sm text-[#16233b]">
                          {titleCase(r.action)}
                        </span>
                        {refLabel && (
                          <span className="rounded-md bg-[#eaf0ff] text-[#245ff2] px-2 py-0.5 text-xs font-mono font-bold">
                            {refLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#4b5d73] leading-relaxed [overflow-wrap:anywhere]">
                        {summary}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4b5d73]">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#eaf0ff] text-[#245ff2] font-bold text-[10px]">
                          {initials(r.actor?.name)}
                        </span>
                        <span className="font-semibold text-[#16233b]">
                          {r.actor?.name || "System"}
                        </span>
                        {r.actor?.role && (
                          <>
                            <span>·</span>
                            <span>{titleCase(r.actor.role)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <time className="text-xs font-medium text-[#4b5d73] whitespace-nowrap">
                        {stamp(r.created_at)}
                      </time>
                      <span className="rounded-lg border border-[#dfe7f0] bg-white px-2.5 py-1 text-xs font-bold text-[#245ff2]">
                        Inspect →
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          !error && "Loading events…"
        )}
      </main>

      {selected && (() => {
        const { parsed, raw } = parseDetails(selected.details);
        const category = classifyEvent(selected.action, selected.entity_type);
        const refLabel = extractRef(selected, parsed);
        const summary = summarizeEvent(selected, parsed, raw);
        const sentence = buildSentence(selected, parsed, summary);
        const jumpLink = resolveJumpLink(selected, parsed, refLabel);
        const hasDiff =
          parsed !== null &&
          parsed.before !== undefined &&
          parsed.after !== undefined;
        const isCalendarDiff =
          hasDiff &&
          isRecord(parsed.after) &&
          Array.isArray(parsed.after.hours);
        const isObjectDiff =
          hasDiff &&
          !isCalendarDiff &&
          isRecord(parsed.before) &&
          isRecord(parsed.after);
        const detailEntries = parsed
          ? Object.entries(parsed).filter(
              ([k]) => k !== "before" && k !== "after",
            )
          : [];
        const rawJson = JSON.stringify(
          {
            ...selected,
            details: parsed ?? raw,
          },
          null,
          2,
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#101d32]/50 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-modal-title"
            onClick={() => setSelected(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[#dfe7f0] bg-white shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#dfe7f0] bg-[#f6f9fc]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${category.badgeClass}`}
                    >
                      {category.label}
                    </span>
                    {refLabel && (
                      <span className="rounded-md bg-[#eaf0ff] text-[#245ff2] px-2 py-0.5 text-xs font-mono font-bold">
                        {refLabel}
                      </span>
                    )}
                  </div>
                  <h2
                    id="audit-modal-title"
                    className="mt-1.5 text-lg font-bold tracking-tight text-[#16233b]"
                  >
                    {titleCase(selected.action)}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#4b5d73]">
                    {stamp(selected.created_at)} (Manila) ·{" "}
                    {titleCase(selected.entity_type)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setSelected(null)}
                  className="rounded-xl border border-[#dfe7f0] bg-white px-3 py-1.5 text-xs font-bold text-[#4b5d73] hover:text-[#16233b] hover:border-[#245ff2] transition"
                >
                  Close
                </button>
              </div>

              <div className="overflow-y-auto p-5 space-y-4 bg-white">
                <div className="rounded-xl border border-[#dfe7f0] bg-[#f2f6fa] p-3.5 text-sm leading-relaxed text-[#16233b]">
                  {sentence}
                </div>

                <div className="rounded-xl border border-[#dfe7f0] bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-full bg-[#eaf0ff] text-[#245ff2] font-bold text-xs flex items-center justify-center shrink-0">
                      {initials(selected.actor?.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-[#4b5d73]">Performed by</div>
                      <div className="text-sm font-bold text-[#16233b] truncate">
                        {selected.actor?.name || "System"}
                      </div>
                      {selected.actor?.email && (
                        <div className="text-xs text-[#4b5d73] truncate">
                          {selected.actor.email}
                        </div>
                      )}
                    </div>
                  </div>
                  {selected.actor?.role && (
                    <span className="rounded-full bg-[#eaf0ff] text-[#245ff2] px-3 py-1 text-xs font-bold">
                      {titleCase(selected.actor.role)}
                    </span>
                  )}
                </div>

                {hasDiff && !isCalendarDiff && (
                  <div className="rounded-xl border border-[#dfe7f0] overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-[#dfe7f0] bg-[#f6f9fc] text-xs font-bold uppercase tracking-wider text-[#4b5d73]">
                      Changes recorded (Before → After)
                    </div>
                    <div className="divide-y divide-[#eef3f8]">
                      {isObjectDiff ? (
                        Array.from(
                          new Set([
                            ...Object.keys(
                              parsed.before as Record<string, unknown>,
                            ),
                            ...Object.keys(
                              parsed.after as Record<string, unknown>,
                            ),
                          ]),
                        )
                          .filter(
                            (k) =>
                              k !== "id" &&
                              k !== "created_at" &&
                              k !== "updated_at",
                          )
                          .map((k) => {
                            const b = (
                              parsed.before as Record<string, unknown>
                            )[k];
                            const a = (parsed.after as Record<string, unknown>)[
                              k
                            ];
                            const changed =
                              JSON.stringify(b) !== JSON.stringify(a);
                            return (
                              <div
                                key={k}
                                className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-3.5 py-2.5 text-xs items-center bg-white"
                              >
                                <span className="font-semibold text-[#4b5d73]">
                                  {titleCase(k)}
                                </span>
                                <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-lg px-2 py-0.5 bg-[#fef2f2] text-[#b91c1c] ${changed ? "line-through" : ""}`}
                                  >
                                    {formatScalar(b, k)}
                                  </span>
                                  <span className="text-[#4b5d73]">→</span>
                                  <span className="rounded-lg px-2 py-0.5 bg-[#e8f7f0] text-[#16805d] font-bold">
                                    {formatScalar(a, k)}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-3.5 py-2.5 text-xs items-center bg-white">
                          <span className="font-semibold text-[#4b5d73]">
                            Value
                          </span>
                          <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                            <span className="rounded-lg px-2 py-0.5 bg-[#fef2f2] text-[#b91c1c] line-through">
                              {formatScalar(parsed.before)}
                            </span>
                            <span className="text-[#4b5d73]">→</span>
                            <span className="rounded-lg px-2 py-0.5 bg-[#e8f7f0] text-[#16805d] font-bold">
                              {formatScalar(parsed.after)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {detailEntries.length > 0 && (
                  <div className="rounded-xl border border-[#dfe7f0] overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-[#dfe7f0] bg-[#f6f9fc] text-xs font-bold uppercase tracking-wider text-[#4b5d73]">
                      Event fields
                    </div>
                    <div className="grid sm:grid-cols-2 gap-px bg-[#eef3f8]">
                      {detailEntries.map(([k, v]) => (
                        <div
                          key={k}
                          className="bg-white px-3.5 py-2.5 space-y-0.5"
                        >
                          <div className="text-xs text-[#4b5d73]">
                            {titleCase(k)}
                          </div>
                          <div className="text-xs [overflow-wrap:anywhere]">
                            {typeof v === "boolean" ? (
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
                                  v
                                    ? "bg-[#e8f7f0] text-[#16805d]"
                                    : "bg-[#fef2f2] text-[#b91c1c]"
                                }`}
                              >
                                {v ? "✓ Yes" : "✕ No"}
                              </span>
                            ) : typeof v === "string" && isUuid(v) ? (
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#16233b]">
                                <span>{shortId(v)}</span>
                                <button
                                  type="button"
                                  onClick={() => copyValue(`field-${k}`, v)}
                                  className="rounded border border-[#dfe7f0] bg-white px-1.5 py-0.5 text-xs font-sans font-bold text-[#245ff2] hover:border-[#245ff2]"
                                >
                                  {copiedKey === `field-${k}`
                                    ? "Copied"
                                    : "Copy"}
                                </button>
                              </span>
                            ) : (
                              <span className="font-semibold text-[#16233b]">
                                {formatScalar(v, k)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-[#dfe7f0] bg-white p-3.5 space-y-2 text-xs">
                  <div className="font-bold uppercase tracking-wider text-[#4b5d73]">
                    Audit references
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#4b5d73]">Event ID</span>
                    <span className="font-mono flex items-center gap-2 text-[#16233b]">
                      {shortId(selected.id)}
                      <button
                        type="button"
                        onClick={() => copyValue("event-id", selected.id)}
                        className="rounded border border-[#dfe7f0] bg-white px-2 py-0.5 font-sans font-bold text-[#245ff2] hover:border-[#245ff2]"
                      >
                        {copiedKey === "event-id" ? "Copied" : "Copy"}
                      </button>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#4b5d73]">
                      {titleCase(selected.entity_type)} ID
                    </span>
                    <span className="font-mono flex items-center gap-2 text-[#16233b]">
                      {shortId(selected.entity_id)}
                      <button
                        type="button"
                        onClick={() =>
                          copyValue("entity-id", selected.entity_id)
                        }
                        className="rounded border border-[#dfe7f0] bg-white px-2 py-0.5 font-sans font-bold text-[#245ff2] hover:border-[#245ff2]"
                      >
                        {copiedKey === "entity-id" ? "Copied" : "Copy"}
                      </button>
                    </span>
                  </div>
                </div>

                <details className="rounded-xl border border-[#dfe7f0] bg-[#f8fafc]">
                  <summary className="cursor-pointer px-3.5 py-2.5 text-xs font-bold text-[#4b5d73] hover:text-[#16233b] select-none">
                    Developer / Raw JSON payload
                  </summary>
                  <div className="px-3.5 pb-3.5 space-y-2">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => copyValue("raw-json", rawJson)}
                        className="rounded-lg border border-[#dfe7f0] bg-white px-2.5 py-1 text-xs font-bold text-[#245ff2] hover:border-[#245ff2]"
                      >
                        {copiedKey === "raw-json" ? "Copied JSON" : "Copy JSON"}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-[#dfe7f0] bg-white p-3 text-xs font-mono text-[#16233b] leading-relaxed">
                      {rawJson}
                    </pre>
                  </div>
                </details>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[#dfe7f0] bg-[#f6f9fc]">
                <div className="text-xs">
                  {jumpLink && (
                    <Link
                      href={jumpLink.href}
                      onClick={() => setSelected(null)}
                      className="font-bold text-[#245ff2] hover:underline"
                    >
                      {jumpLink.label}
                    </Link>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-xl bg-[#245ff2] text-white px-4 py-2 text-xs font-bold hover:brightness-95 transition"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </StaffFrame>
  );
}
