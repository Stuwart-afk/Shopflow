"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";

const adminItems = [
  ["Overview", "/admin/dashboard"],
  ["Appointments", "/admin/appointments"],
  ["Repair jobs", "/admin/repair-jobs"],
  ["Mechanics", "/admin/mechanics"],
  ["Users & roles", "/admin/users"],
  ["Services", "/admin/services"],
  ["Operating Hours", "/admin/settings"],
  ["Reports", "/admin/reports"],
  ["Audit log", "/admin/audit"],
] as const;

const advisorItems = [
  ["Overview", "/advisor/dashboard"],
  ["Appointments", "/advisor/appointments"],
  ["Repair jobs", "/advisor/repair-jobs"],
  ["Inspectors", "/advisor/inspectors"],
  ["Estimates", "/advisor/estimates"],
  ["Mechanics", "/advisor/mechanics"],
  ["Quality & release", "/advisor/quality"],
  ["Customers", "/advisor/customers"],
  ["Reports", "/advisor/reports"],
] as const;

const inspectorItems = [
  ["Assigned inspections", "/inspector/dashboard"],
] as const;

type StaffRole = "admin" | "advisor" | "inspector";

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

  useEffect(() => {
    try {
      const raw = localStorage.getItem("user");
      if (raw) {
        const parsed = JSON.parse(raw);
        setUserName(parsed?.name || "");
      }
    } catch {
      // Ignore malformed localStorage payload
    }
  }, []);

  const items =
    role === "admin"
      ? adminItems
      : role === "inspector"
        ? inspectorItems
        : advisorItems;
  const label =
    role === "admin"
      ? "Owner operations"
      : role === "inspector"
        ? "Inspection desk"
        : "Workshop operations";
  const detail =
    role === "admin"
      ? "All role oversight · live data"
      : role === "inspector"
        ? "Initial & final QC · live data"
        : "Service advisor · live database";
  const roleBadge =
    role === "admin"
      ? "Admin"
      : role === "inspector"
        ? "Vehicle Inspector"
        : "Service Advisor";

  return (
    <div className="sf-shell min-h-screen">
      <div className="flex min-h-screen">
        <aside className="sf-sidebar hidden w-64 shrink-0 flex-col px-4 py-7 text-white lg:flex">
          <Link
            href={
              role === "admin"
                ? "/admin/dashboard"
                : role === "inspector"
                  ? "/inspector/dashboard"
                  : "/advisor/dashboard"
            }
            className="flex items-center gap-2.5 px-2 text-xl font-bold tracking-tight"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-xs font-extrabold text-white">
              SF
            </span>
            <span>ShopFlow.</span>
          </Link>
          <div className="mt-7 rounded-xl bg-white/5 px-3.5 py-3 text-xs">
            <b className="text-white">{label}</b>
            <div className="mt-1 text-slate-400">{detail}</div>
          </div>
          <nav className="mt-6 space-y-1.5">
            {items.map(([name, href]) => (
              <Link
                key={name}
                href={href}
                className={`block rounded-xl px-4 py-2.5 text-xs ${
                  active === name
                    ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {name}
              </Link>
            ))}
          </nav>
          {userName && (
            <div className="mt-auto border-t border-white/10 px-2 pt-4 text-xs">
              <div className="font-bold text-white">{userName}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{roleBadge}</div>
            </div>
          )}
        </aside>
        <main className="sf-main">
          <header className="sf-topbar flex items-center justify-between px-5 py-3.5 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="font-bold text-slate-900 lg:hidden">ShopFlow.</span>
              <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600 sm:inline-flex">
                {roleBadge}
              </span>
              {userName && (
                <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                  {userName}
                </span>
              )}
            </div>
            <button
              onClick={() => {
                localStorage.removeItem("access_token");
                localStorage.removeItem("user");
                router.push("/login");
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-600 hover:text-blue-600"
            >
              Sign out
            </button>
          </header>
          <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-5 py-3 lg:hidden">
            {items.map(([name, href]) => (
              <Link
                key={name}
                href={href}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs ${
                  active === name
                    ? "bg-blue-600 font-bold text-white"
                    : "border border-slate-200 text-slate-600"
                }`}
              >
                {name}
              </Link>
            ))}
          </nav>
          {children}
        </main>
      </div>
    </div>
  );
}
