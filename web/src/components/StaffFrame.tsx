"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode } from "react";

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
  ["Mechanics", "/advisor/mechanics"],
  ["Inspectors", "/advisor/inspectors"],
  ["Customers", "/advisor/customers"],
  ["Estimates", "/advisor/estimates"],
  ["Quality & release", "/advisor/quality"],
  ["Reports", "/advisor/reports"],
] as const;

export default function StaffFrame({
  role,
  active,
  children,
}: {
  role: "admin" | "advisor";
  active: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const items = role === "admin" ? adminItems : advisorItems;
  const label = role === "admin" ? "Owner operations" : "Workshop operations";
  const detail =
    role === "admin"
      ? "All role oversight · live data"
      : "Cebu City · Live database";
  return (
    <div className="sf-shell min-h-screen">
      <div className="flex min-h-screen">
        <aside className="sf-sidebar hidden w-64 shrink-0 flex-col px-4 py-7 text-white lg:flex">
          <div className="text-xl font-bold">ShopFlow.</div>
          <div className="mt-8 text-xs">
            <b>{label}</b>
            <div className="mt-1 text-slate-400">{detail}</div>
          </div>
          <nav className="mt-8 space-y-2">
            {items.map(([name, href]) => (
              <Link
                key={name}
                href={href}
                className={`block rounded-xl px-4 py-3 text-xs ${active === name ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}
              >
                {name}
              </Link>
            ))}
          </nav>
          <div className="mt-auto text-xs">
            <div className="font-bold">Signed-in staff</div>
            <button
              onClick={() => {
                localStorage.removeItem("access_token");
                localStorage.removeItem("user");
                router.push("/login");
              }}
              className="mt-1 text-slate-400 hover:text-white"
            >
              Sign out
            </button>
          </div>
        </aside>
        <main className="sf-main">
          <header className="sf-topbar flex items-center justify-between px-5 py-4 lg:px-8">
            <div className="text-xs text-slate-500">ShopFlow · {label}</div>
            <Link
              href={
                role === "admin" ? "/admin/dashboard" : "/advisor/dashboard"
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:border-blue-600"
            >
              Back to overview
            </Link>
          </header>
          <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-5 py-3 lg:hidden">
            {items.map(([name, href]) => (
              <Link
                key={name}
                href={href}
                className={`whitespace-nowrap rounded px-3 py-2 text-xs ${active === name ? "bg-blue-600 font-bold text-white" : "border"}`}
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
