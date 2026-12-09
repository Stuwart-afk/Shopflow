"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import api, { staffApi } from "@/lib/api";
import type { Notification, RepairJob, SessionUser } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";

const adminItems = [
  ["Overview", "/admin/dashboard"],
  ["Live operations", "/admin/operations"],
  ["Catalog & pricing", "/admin/services"],
  ["Shop settings", "/admin/settings"],
  ["Users & roles", "/admin/users"],
  ["Reports & revenue", "/admin/reports"],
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
] as const;

const ACTIVE_ALIASES: Record<string, string> = {
  Appointments: "Appointments",
  "Repair jobs": "Repair jobs",
  Mechanics: "Workshop dispatch",
  Inspectors: "Workshop dispatch",
  Services: "Catalog & pricing",
  "Operating Hours": "Shop settings",
  "Users & roles": "Users & roles",
  Reports: "Reports & revenue",
};

const ADMIN_ALIASES: Record<string, string> = {
  Appointments: "Live operations",
  "Repair jobs": "Live operations",
  Mechanics: "Live operations",
  Services: "Catalog & pricing",
  "Operating Hours": "Shop settings",
  Reports: "Reports & revenue",
};

const inspectorItems = [
  ["Assigned inspections", "/inspector/dashboard"],
] as const;

type StaffRole = "admin" | "advisor" | "inspector";

function formatStaffNotifBadge(type?: string): string {
  const key = (type || "").toLowerCase();
  if (key.includes("appointment")) return "APPOINTMENT";
  if (key.includes("estimate")) return "ESTIMATE";
  if (key.includes("message") || key.includes("note")) return "MESSAGE";
  if (key.includes("quality") || key.includes("qc")) return "QUALITY CHECK";
  if (key.includes("delivered") || key.includes("pickup")) return "READY / RELEASE";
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

  const loadNotifications = useCallback(async () => {
    try {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("access_token")
          : null;
      if (!token) return;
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
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleToastClick = async (notif: Notification) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastNotif(null);
    void markRead(notif.id);
    const type = (notif.type || "").toLowerCase();
    const jobMatch = /SF-\d{4}-\d+/i.exec(notif.message || "");
    const jobNumber = jobMatch?.[0]?.toUpperCase();

    try {
      if (role === "inspector") {
        if (jobNumber) {
          const res = await api.get<RepairJob[]>("/repair-jobs/inspector-assigned");
          const found = (res.data || []).find(
            (j) => String(j.job_number || "").toUpperCase() === jobNumber,
          );
          if (found) {
            if (
              type.includes("quality") ||
              ["completed_for_quality_check", "quality_check"].includes(found.status)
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
        router.push(role === "admin" ? "/admin/operations" : "/advisor/appointments");
        return;
      }
      if (jobNumber) {
        const jobs = await staffApi.repairJobs();
        const found = jobs.find(
          (j) => String(j.job_number || "").toUpperCase() === jobNumber,
        );
        if (found) {
          router.push(`${base}/repair-jobs/${found.id}`);
          return;
        }
      }
      router.push(role === "admin" ? "/admin/operations" : "/advisor/repair-jobs");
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
        }
      } catch {
        // Ignore malformed localStorage payload
      }
      void loadNotifications();
    });
    return () => {
      cancelled = true;
    };
  }, [loadNotifications]);

  useRealtimeSync(loadNotifications);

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
        item.id === id ? { ...item, read_at: item.read_at || new Date().toISOString() } : item,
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
                  if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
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
        <aside className="sf-sidebar hidden w-64 shrink-0 flex-col px-4 py-7 text-white lg:flex">
          <Link
            href={homeHref}
            className="flex items-center gap-2.5 px-2 text-xl font-bold tracking-tight"
          >
            <BrandMark />
            <span>ShopFlow.</span>
          </Link>
          <div className="mt-7 rounded-xl bg-white/5 px-3.5 py-3 text-sm">
            <b className="text-white">{label}</b>
            <div className="mt-1 text-xs text-slate-300">{detail}</div>
          </div>
          <nav className="mt-6 space-y-1.5">
            {items.map(([name, href]) => (
              <Link
                key={name}
                href={href}
                className={`block rounded-xl px-4 py-2.5 text-sm ${
                  normalizedActive === name
                    ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20"
                    : "font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {name}
              </Link>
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
                  <span>ShopFlow.</span>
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
                  <Link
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
                  </Link>
                ))}
              </nav>
              {userName && (
                <div className="mt-4 border-t border-white/10 px-2 pt-4 text-sm">
                  <div className="font-bold text-white">{userName}</div>
                  <div className="mt-0.5 text-xs text-slate-300">{roleBadge}</div>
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
              <span className="font-bold text-slate-900 lg:hidden">ShopFlow.</span>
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
                            onClick={() => void markRead(item.id)}
                            className={`block w-full px-4 py-3 text-left text-xs transition hover:bg-slate-50 ${
                              item.read_at ? "bg-white text-slate-600" : "bg-blue-50/50 text-slate-900"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold capitalize text-blue-700">
                                {String(item.type || "alert").replaceAll("_", " ")}
                              </span>
                              {!item.read_at && (
                                <span className="h-2 w-2 rounded-full bg-blue-600" />
                              )}
                            </div>
                            <p className="mt-1 leading-relaxed">{item.message}</p>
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
        </main>
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 26 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M15.7171 5.92136C15.5033 6.13945 15.3836 6.43265 15.3836 6.73803C15.3836 7.04341 15.5033 7.33661 15.7171 7.5547L17.5838 9.42136C17.8019 9.63513 18.0951 9.75486 18.4004 9.75486C18.7058 9.75486 18.999 9.63513 19.2171 9.42136L22.8408 5.79886C23.2141 5.4232 23.8476 5.5422 23.9876 6.0532C24.3401 7.33522 24.3202 8.69111 23.9302 9.96222C23.5402 11.2333 22.7962 12.3671 21.7854 13.2308C20.7746 14.0945 19.5386 14.6525 18.2222 14.8394C16.9059 15.0264 15.5634 14.8345 14.3521 14.2864L5.12378 23.5147C4.65965 23.9787 4.03022 24.2393 3.37395 24.2392C2.71768 24.239 2.08834 23.9782 1.62436 23.5141C1.16039 23.05 0.899793 22.4206 0.899902 21.7643C0.900012 21.108 1.16082 20.4787 1.62495 20.0147L10.8533 10.7864C10.3051 9.57503 10.1133 8.23263 10.3002 6.91624C10.4871 5.59985 11.0451 4.36392 11.9088 3.35308C12.7726 2.34224 13.9063 1.59829 15.1774 1.20829C16.4485 0.818295 17.8044 0.798375 19.0864 1.15086C19.5974 1.29086 19.7164 1.9232 19.3419 2.29886L15.7171 5.92136Z"
        strokeWidth="1.8"
        strokeLinecap="round"
        stroke="#245FF2"
      />
    </svg>
  );
}
