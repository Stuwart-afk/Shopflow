"use client";

import { Fragment } from "react";
import { clearQuoteDrafts } from "@/lib/estimateDraft";
import { jobLink } from "@/lib/advisor";
import AdvisorChat from "./AdvisorChat";
import Image from "next/image";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import api, { staffApi } from "@/lib/api";
import type { Notification, RepairJob, SessionUser } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";

const adminItems = [
  ["Overview", "/admin/dashboard"],
  ["Live operations", "/admin/operations"],
  ["Customers", "/admin/customers"],
  ["Vehicles", "/admin/vehicles"],
  ["Catalog & pricing", "/admin/services"],
  ["Shop settings", "/admin/settings"],
  ["Users & roles", "/admin/users"],
  ["Reports & analytics", "/admin/reports"],
  ["Audit log", "/admin/audit"],
] as const;

const advisorItems = [
  ["Overview", "/advisor/dashboard"],
  ["Appointments", "/advisor/appointments"],
  ["Repair jobs", "/advisor/repair-jobs"],
  ["Estimates", "/advisor/estimates"],
  ["Workshop dispatch", "/advisor/dispatch"],
  ["Quality & release", "/advisor/quality"],
  ["Customers", "/advisor/customers"],
  ["Vehicles", "/advisor/vehicles"],
] as const;

const ACTIVE_ALIASES: Record<string, string> = {
  Appointments: "Appointments",
  "Repair jobs": "Repair jobs",
  Mechanics: "Workshop dispatch",
  Inspectors: "Workshop dispatch",
  Services: "Catalog & pricing",
  "Operating Hours": "Shop settings",
  "Users & roles": "Users & roles",
  Reports: "Reports & analytics",
};

const ADMIN_ALIASES: Record<string, string> = {
  Appointments: "Live operations",
  "Repair jobs": "Live operations",
  Mechanics: "Live operations",
  Services: "Catalog & pricing",
  "Operating Hours": "Shop settings",
  Reports: "Reports & analytics",
};

const INSPECTOR_ALIASES: Record<string, string> = {
  "Assigned inspections": "Today",
};

const inspectorItems = [
  ["Today", "/inspector/dashboard"],
  ["Initial inspections", "/inspector/dashboard?tab=initial"],
  ["Final QC", "/inspector/dashboard?tab=quality"],
  ["Completed & history", "/inspector/dashboard?tab=completed"],
  ["Vehicle lookup", "/inspector/dashboard?tab=lookup"],
] as const;

type StaffRole = "admin" | "advisor" | "inspector";

function formatStaffNotifBadge(type?: string): string {
  const key = (type || "").toLowerCase();
  if (key.includes("appointment")) return "APPOINTMENT";
  if (key.includes("estimate")) return "ESTIMATE";
  if (key.includes("message") || key.includes("note")) return "MESSAGE";
  if (key.includes("quality") || key.includes("qc")) return "QUALITY CHECK";
  if (key.includes("delivered") || key.includes("pickup"))
    return "READY / RELEASE";
  if (key.includes("repair")) return "REPAIR UPDATE";
  return "WORKSHOP ALERT";
}

export default function StaffFrame({
  role,
  active,
  children,
}: {
  role: StaffRole;
  active: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [userName, setUserName] = useState<string>("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [toastNotif, setToastNotif] = useState<Notification | null>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const toastInitializedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [requests, setRequests] = useState<Record<string, number>>({});
  const groups: Record<string, string> = {
    Overview: "Workspace",
    Customers: "Records",
    "Catalog & pricing": "Management",
    "Reports & analytics": "Insights",
  };
  const loadNotifications = useCallback(async () => {
    try {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("access_token")
          : null;
      if (!token) return;
      if (role === "admin")
        void api
          .get("/admin/requests")
          .then((r) => setRequests(r.data))
          .catch(() => {});
      const list = await staffApi.notifications();
      const items = Array.isArray(list) ? list : [];
      setNotifications(items);

      if (!toastInitializedRef.current) {
        toastInitializedRef.current = true;
        seenNotifIdsRef.current = new Set(items.map((n) => n.id));
        return;
      }

      const fresh = items.find(
        (n) => !n.read_at && !seenNotifIdsRef.current.has(n.id),
      );
      for (const item of items) {
        seenNotifIdsRef.current.add(item.id);
      }
      if (fresh) {
        setToastNotif(fresh);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => {
          setToastNotif(null);
        }, 4500);
      }
    } catch {
      // Non-blocking topbar alert refresh
    }
  }, [role]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const chatRef = useRef<{ open: (path: string) => void }>(null);
  const handleToastClick = async (notif: Notification) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastNotif(null);
    void markRead(notif.id);
    if (role === "advisor" && notif.chat_job_id && notif.chat_thread) {
      setBellOpen(false);
      chatRef.current?.open(
        "/chat/" + notif.chat_job_id + "/" + notif.chat_thread,
      );
      return;
    }
    const type = (notif.type || "").toLowerCase();
    const jobMatch = /SF-\d{4}-\d+/i.exec(notif.message || "");
    const jobNumber = jobMatch?.[0]?.toUpperCase();

    try {
      if (role === "inspector") {
        if (jobNumber) {
          const res = await api.get<RepairJob[]>(
            "/repair-jobs/inspector-assigned",
          );
          const found = (res.data || []).find(
            (j) => String(j.job_number || "").toUpperCase() === jobNumber,
          );
          if (found) {
            if (
              type.includes("quality") ||
              type.includes("qc") ||
              ["completed_for_quality_check", "quality_check"].includes(
                found.status,
              )
            ) {
              router.push(`/inspector/quality/${found.id}`);
              return;
            }
            router.push(`/inspector/inspection/${found.id}`);
            return;
          }
        }
        router.push("/inspector/dashboard");
        return;
      }

      const base = role === "admin" ? "/admin" : "/advisor";
      if (type.includes("appointment") && !jobNumber) {
        router.push(
          role === "admin" ? "/admin/operations" : "/advisor/appointments",
        );
        return;
      }
      if (jobNumber) {
        const jobs = (await staffApi.staffWorkspace("lookup", jobNumber)).jobs;
        const found = jobs.find(
          (j) => String(j.job_number || "").toUpperCase() === jobNumber,
        );
        if (found) {
          const target =
            type === "completion_proposed"
              ? "completion"
              : type === "repair_finding"
                ? "findings"
                : type === "inspection_report_submitted"
                  ? "inspection"
                  : type.startsWith("quality_inspection")
                    ? "quality"
                    : "";
          setBellOpen(false);
          router.push(
            role === "advisor"
              ? jobLink(found.id, target)
              : base + "/repair-jobs/" + found.id,
          );
          return;
        }
      }
      router.push(
        role === "admin" ? "/admin/operations" : "/advisor/repair-jobs",
      );
    } catch {
      router.push(
        role === "inspector"
          ? "/inspector/dashboard"
          : role === "admin"
            ? "/admin/operations"
            : "/advisor/repair-jobs",
      );
    }
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem("user");
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SessionUser>;
          setUserName(parsed?.name || "");
          if (
            role === "inspector" &&
            parsed?.role &&
            parsed.role !== "vehicle_inspector" &&
            parsed.role !== "admin"
          ) {
            router.replace(
              parsed.role === "service_advisor"
                ? "/advisor/dashboard"
                : "/login",
            );
            return;
          }
        }
      } catch {
        // Ignore malformed localStorage payload
      }
      void loadNotifications();
    });
    return () => {
      cancelled = true;
    };
  }, [loadNotifications, role, router]);

  const [chatVersion, setChatVersion] = useState(0);
  useRealtimeSync(() => {
    setChatVersion((v) => v + 1);
    return loadNotifications();
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        setBellOpen(false);
      }
    };
    const onMouseDown = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, []);

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const markRead = async (id: string) => {
    setNotifications((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, read_at: item.read_at || new Date().toISOString() }
          : item,
      ),
    );
    try {
      await staffApi.markNotificationRead(id);
    } catch {
      // Ignore transient error
    }
  };

  const markAllRead = async () => {
    const now = new Date().toISOString();
    setNotifications((current) =>
      current.map((item) => ({ ...item, read_at: item.read_at || now })),
    );
    try {
      await staffApi.markAllNotificationsRead();
    } catch {
      // Ignore transient error
    }
  };

  const items =
    role === "admin"
      ? adminItems
      : role === "inspector"
        ? inspectorItems
        : advisorItems;
  const normalizedActive =
    role === "admin"
      ? (ADMIN_ALIASES[active] ?? active)
      : role === "advisor"
        ? (ACTIVE_ALIASES[active] ?? active)
        : role === "inspector"
          ? (INSPECTOR_ALIASES[active] ?? active)
          : active;
  const label =
    role === "admin"
      ? "Owner operations"
      : role === "inspector"
        ? "Inspection desk"
        : "Workshop operations";
  const detail =
    role === "admin"
      ? "All role oversight "
      : role === "inspector"
        ? "Initial & final QC "
        : "Service advisor";
  const roleBadge =
    role === "admin"
      ? "Admin"
      : role === "inspector"
        ? "Vehicle Inspector"
        : "Service Advisor";
  const homeHref =
    role === "admin"
      ? "/admin/dashboard"
      : role === "inspector"
        ? "/inspector/dashboard"
        : "/advisor/dashboard";

  return (
    <div className="sf-shell min-h-screen">
      {toastNotif && (
        <div className="sf-no-print fixed left-1/2 top-4 z-50 w-[92vw] max-w-md -translate-x-1/2">
          <div
            role="button"
            tabIndex={0}
            onClick={() => void handleToastClick(toastNotif)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void handleToastClick(toastNotif);
              }
            }}
            className="cursor-pointer overflow-hidden rounded-xl border border-slate-700 bg-slate-900 text-white shadow-2xl transition hover:border-blue-500"
          >
            <div className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded bg-blue-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white">
                  {formatStaffNotifBadge(toastNotif.type)}
                </span>
                <p className="mt-1.5 text-xs font-medium leading-relaxed text-slate-100">
                  {toastNotif.message}
                </p>
                <span className="mt-1 inline-block text-[11px] font-bold text-blue-400">
                  Click to view progress →
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={(e) => {
                  e.stopPropagation();
                  if (toastTimerRef.current)
                    clearTimeout(toastTimerRef.current);
                  setToastNotif(null);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="flex min-h-screen">
        <aside className="sf-sidebar sticky top-0 h-dvh hidden w-64 shrink-0 flex-col px-4 py-7 text-white lg:flex">
          <Link
            href={homeHref}
            className="flex items-center gap-2.5 px-2 text-xl font-bold tracking-tight"
          >
            <BrandMark />
            <span>ShopFlow</span>
          </Link>
          <div className="mt-7 rounded-xl bg-white/5 px-3.5 py-3 text-sm">
            <b className="text-white">{label}</b>
            <div className="mt-1 text-xs text-slate-300">{detail}</div>
          </div>
          <nav className="mt-3 space-y-1 overflow-y-auto">
            {items.map(([name, href]) => (
              <Fragment key={href}>
                {role === "admin" && groups[name] && (
                  <p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    {groups[name]}
                  </p>
                )}
                {role === "advisor" &&
                  ["Overview", "Repair jobs", "Customers"].includes(name) && (
                    <p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      {name === "Overview"
                        ? "Workspace"
                        : name === "Repair jobs"
                          ? "Workshop"
                          : "Records"}
                    </p>
                  )}
                <Link
                  aria-current={normalizedActive === name ? "page" : undefined}
                  key={name}
                  href={href}
                  className={`block rounded-xl px-4 py-2.5 text-sm ${
                    normalizedActive === name
                      ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20"
                      : "font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {name}
                  {role === "admin" && !!requests[name] && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 text-xs text-amber-900">
                      {requests[name]}
                    </span>
                  )}
                </Link>
              </Fragment>
            ))}
          </nav>
          {userName && (
            <div className="mt-auto border-t border-white/10 px-2 pt-4 text-sm">
              <div className="font-bold text-white">{userName}</div>
              <div className="mt-0.5 text-xs text-slate-300">{roleBadge}</div>
            </div>
          )}
        </aside>

        {drawerOpen && (
          <div
            className="sf-no-print fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Staff navigation"
          >
            <div
              className="fixed inset-0 bg-slate-950/55"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="sf-sidebar relative z-10 flex w-72 max-w-[85vw] flex-col px-4 py-6 text-white shadow-2xl">
              <div className="flex items-center justify-between px-2">
                <Link
                  href={homeHref}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2.5 text-xl font-bold tracking-tight"
                >
                  <BrandMark />
                  <span>ShopFlow</span>
                </Link>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  ×
                </button>
              </div>
              <div className="mt-5 rounded-xl bg-white/5 px-3.5 py-3 text-sm">
                <b className="text-white">{label}</b>
                <div className="mt-1 text-xs text-slate-300">{detail}</div>
              </div>
              <nav className="mt-5 flex-1 space-y-1.5 overflow-y-auto">
                {items.map(([name, href]) => (
                  <Fragment key={href}>
                    {role === "admin" && groups[name] && (
                      <p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                        {groups[name]}
                      </p>
                    )}
                    {role === "advisor" &&
                      ["Overview", "Repair jobs", "Customers"].includes(
                        name,
                      ) && (
                        <p className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                          {name === "Overview"
                            ? "Workspace"
                            : name === "Repair jobs"
                              ? "Workshop"
                              : "Records"}
                        </p>
                      )}
                    <Link
                      aria-current={
                        normalizedActive === name ? "page" : undefined
                      }
                      key={name}
                      href={href}
                      onClick={() => setDrawerOpen(false)}
                      className={`block rounded-xl px-4 py-2.5 text-sm ${
                        normalizedActive === name
                          ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20"
                          : "font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                    >
                      {name}
                      {role === "admin" && !!requests[name] && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 text-xs text-amber-900">
                          {requests[name]}
                        </span>
                      )}
                    </Link>
                  </Fragment>
                ))}
              </nav>
              {userName && (
                <div className="mt-4 border-t border-white/10 px-2 pt-4 text-sm">
                  <div className="font-bold text-white">{userName}</div>
                  <div className="mt-0.5 text-xs text-slate-300">
                    {roleBadge}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <main className="sf-main">
          <header className="sf-topbar flex items-center justify-between px-5 py-3.5 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-500 hover:text-blue-600 lg:hidden"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <span className="font-bold text-slate-900 lg:hidden">
                ShopFlow
              </span>
              <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 sm:inline-flex">
                {roleBadge}
              </span>
              {userName && (
                <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                  {userName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <div ref={bellRef} className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  onClick={() => {
                    setBellOpen((open) => !open);
                    if (!bellOpen) void loadNotifications();
                  }}
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-600 hover:text-blue-600"
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <span className="text-xs font-bold text-slate-900">
                        Alerts ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.slice(0, 15).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (
                                item.chat_thread ||
                                role === "inspector" ||
                                role === "advisor"
                              ) {
                                setBellOpen(false);
                                void handleToastClick(item);
                              } else {
                                void markRead(item.id);
                              }
                            }}
                            className={`block w-full px-4 py-3 text-left text-xs transition hover:bg-slate-50 ${
                              item.read_at
                                ? "bg-white text-slate-600"
                                : "bg-blue-50/50 text-slate-900"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold capitalize text-blue-700">
                                {String(item.type || "alert").replaceAll(
                                  "_",
                                  " ",
                                )}
                              </span>
                              {!item.read_at && (
                                <span className="h-2 w-2 rounded-full bg-blue-600" />
                              )}
                            </div>
                            <p className="mt-1 leading-relaxed">
                              {item.message}
                            </p>
                            <span className="mt-1 block text-[11px] text-slate-400">
                              {new Date(item.created_at).toLocaleString()}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  clearQuoteDrafts();
                  localStorage.removeItem("access_token");
                  localStorage.removeItem("user");
                  router.push("/login");
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-600 hover:text-blue-600"
              >
                Sign out
              </button>
            </div>
          </header>
          {children}
          {role === "advisor" && (
            <AdvisorChat ref={chatRef} version={chatVersion} />
          )}
        </main>
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <Image
      src="/logo.png"
      alt="ShopFlow logo"
      width={28}
      height={28}
      className="rounded-lg object-cover"
    />
  );
}
