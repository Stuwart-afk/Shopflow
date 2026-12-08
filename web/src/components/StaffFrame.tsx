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
                  active === name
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
        <main className="sf-main">
          <header className="sf-topbar flex items-center justify-between px-5 py-3.5 lg:px-8">
            <div className="flex items-center gap-3">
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
