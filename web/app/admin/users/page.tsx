"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  getErrorPayloadMessage,
  type StaffUser,
  type UserRole,
} from "@/lib/types";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";

const ROLES = [
  "customer",
  "service_advisor",
  "mechanic",
  "vehicle_inspector",
  "admin",
] as const;

type StaffRole =
  | "admin"
  | "service_advisor"
  | "mechanic"
  | "vehicle_inspector";

export default function UsersPage() {
  const [rows, setRows] = useState<StaffUser[]>([]);
  const [originalMap, setOriginalMap] = useState<
    Record<string, { role: string; is_active: boolean }>
  >({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [confirmRow, setConfirmRow] = useState<StaffUser | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "service_advisor" as StaffRole,
  });

  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const users = await staffApi.users();
      setRows(users);
      const snapshot: Record<string, { role: string; is_active: boolean }> = {};
      for (const u of users) {
        snapshot[u.id] = { role: u.role, is_active: Boolean(u.is_active) };
      }
      setOriginalMap(snapshot);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load users."));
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

  const counts = useMemo(
    () => ({
      total: rows.length,
      staff: rows.filter((r) => r.role !== "customer" && r.is_active).length,
      customers: rows.filter((r) => r.role === "customer").length,
      inactive: rows.filter((r) => !r.is_active).length,
    }),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (roleFilter !== "all" && row.role !== roleFilter) return false;
      if (statusFilter === "active" && !row.is_active) return false;
      if (statusFilter === "inactive" && row.is_active) return false;
      if (!q) return true;
      return `${row.name || ""} ${row.email || ""}`.toLowerCase().includes(q);
    });
  }, [rows, search, roleFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = filteredRows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const createStaff = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    setSuccess("");
    try {
      await staffApi.createStaff(form);
      setForm({
        name: "",
        email: "",
        password: "",
        role: "service_advisor",
      });
      setSuccess("Staff account created successfully.");
      await load();
    } catch (e: unknown) {
      const msg = getErrorPayloadMessage(e);
      setError(
        Array.isArray(msg)
          ? msg.join(", ")
          : msg || "Unable to create staff account.",
      );
    } finally {
      setCreating(false);
    }
  };

  const executeSave = async (row: StaffUser) => {
    setSavingId(row.id);
    setError("");
    setSuccess("");
    try {
      await staffApi.updateUser(row.id, {
        role: row.role as UserRole,
        is_active: row.is_active,
      });
      setSuccess(`${row.name}'s access was updated.`);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to update user."));
    } finally {
      setSavingId("");
    }
  };

  const requestSave = (row: StaffUser) => {
    const prev = originalMap[row.id];
    const deactivating = prev?.is_active && !row.is_active;
    const roleChanged = prev && prev.role !== row.role;
    if (deactivating || roleChanged) {
      setConfirmRow(row);
      return;
    }
    void executeSave(row);
  };

  return (
    <StaffFrame role="admin" active="Users & roles">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">Access control</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Users & roles
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage staff accounts, roles, and access status across ShopFlow.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-60"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sf-card p-5">
            <div className="text-2xl font-extrabold text-slate-900">
              {counts.total}
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-500">
              Total accounts
            </div>
          </div>
          <div className="sf-card border-blue-200 bg-blue-50/40 p-5">
            <div className="text-2xl font-extrabold text-slate-900">
              {counts.staff}
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-500">
              Active staff
            </div>
          </div>
          <div className="sf-card p-5">
            <div className="text-2xl font-extrabold text-slate-900">
              {counts.customers}
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-500">
              Customers
            </div>
          </div>
          <div className="sf-card p-5">
            <div className="text-2xl font-extrabold text-slate-900">
              {counts.inactive}
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-500">
              Inactive accounts
            </div>
          </div>
        </section>

        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            {error}
          </div>
        )}
        <SuccessModal
          open={Boolean(success)}
          title="User Access Updated"
          message={success}
          onClose={() => setSuccess("")}
        />

        <section className="sf-card mt-6 p-5">
          <h2 className="text-base font-bold text-slate-900">
            Create staff account
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Provision an administrator, service advisor, mechanic, or vehicle inspector account.
          </p>
          <form onSubmit={createStaff} className="mt-4 grid gap-3 md:grid-cols-5">
            <input
              required
              className="sf-input p-2.5 text-sm"
              placeholder="Full name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              required
              type="email"
              className="sf-input p-2.5 text-sm"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <input
              required
              minLength={8}
              type="password"
              className="sf-input p-2.5 text-sm"
              placeholder="Temporary password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <select
              className="sf-input p-2.5 text-sm"
              value={form.role}
              onChange={(e) =>
                setForm({ ...form, role: e.target.value as StaffRole })
              }
            >
              {(
                [
                  "service_advisor",
                  "mechanic",
                  "vehicle_inspector",
                  "admin",
                ] as StaffRole[]
              ).map((role) => (
                <option key={role} value={role}>
                  {role.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <button
              disabled={creating}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create account"}
            </button>
          </form>
        </section>

        <section className="sf-card mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or email..."
              className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="sf-input p-2.5 text-xs font-semibold"
              >
                <option value="all">All roles</option>
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="sf-input p-2.5 text-xs font-semibold"
              >
                <option value="all">All statuses</option>
                <option value="active">Active only</option>
                <option value="inactive">Inactive only</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Access</th>
                  <th className="p-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td className="p-6 text-slate-500" colSpan={5}>
                      Loading users...
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td className="p-6 text-slate-500" colSpan={5}>
                      No users match the current filter.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => {
                    const prev = originalMap[row.id];
                    const isDirty =
                      prev &&
                      (prev.role !== row.role ||
                        prev.is_active !== Boolean(row.is_active));
                    return (
                      <tr className="border-t border-slate-100" key={row.id}>
                        <td className="p-4 font-semibold text-slate-900">
                          {row.name}
                        </td>
                        <td className="p-4 text-slate-600">{row.email}</td>
                        <td className="p-4">
                          <select
                            value={row.role}
                            onChange={(e) =>
                              setRows((current) =>
                                current.map((item) =>
                                  item.id === row.id
                                    ? { ...item, role: e.target.value }
                                    : item,
                                ),
                              )
                            }
                            className="sf-input p-2 text-xs"
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {role.replaceAll("_", " ")}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-4">
                          <button
                            type="button"
                            onClick={() =>
                              setRows((current) =>
                                current.map((item) =>
                                  item.id === row.id
                                    ? { ...item, is_active: !item.is_active }
                                    : item,
                                ),
                              )
                            }
                            className={`rounded-full px-3 py-1 text-xs font-bold ${
                              row.is_active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {row.is_active ? "Active" : "Inactive"}
                          </button>
                        </td>
                        <td className="p-4">
                          <button
                            type="button"
                            disabled={savingId === row.id || !isDirty}
                            onClick={() => requestSave(row)}
                            className="sf-primary rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40"
                          >
                            {savingId === row.id ? "Saving..." : "Save"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {!loading && filteredRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredRows.length)} of{" "}
                {filteredRows.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage === 1}
                  onClick={() => setPage((p) => Math.max(1, Math.min(p, pageCount) - 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-semibold text-slate-700">
                  Page {safePage} of {pageCount}
                </span>
                <button
                  type="button"
                  disabled={safePage >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount, Math.min(p, pageCount) + 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      <ConfirmDialog
        open={Boolean(confirmRow)}
        title={
          confirmRow
            ? `Update access for ${confirmRow.name}?`
            : "Confirm access change"
        }
        description={
          confirmRow
            ? `This will set their role to "${String(confirmRow.role).replaceAll("_", " ")}" and account status to ${confirmRow.is_active ? "Active" : "Inactive"}.`
            : ""
        }
        confirmLabel="Confirm update"
        tone={confirmRow && !confirmRow.is_active ? "danger" : "warning"}
        onCancel={() => setConfirmRow(null)}
        onConfirm={() => {
          const target = confirmRow;
          setConfirmRow(null);
          if (target) void executeSave(target);
        }}
      />
    </StaffFrame>
  );
}
