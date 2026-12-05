"use client";

import { useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";

const emptyForm = {
  name: "",
  description: "",
  estimated_duration_minutes: 60,
  is_active: true,
};
const categoryFor = (name: string) =>
  /brake|wheel|tire/i.test(name)
    ? "Brakes / wheels"
    : /oil|maintenance|service/i.test(name)
      ? "Maintenance"
      : /ac|diagnos/i.test(name)
        ? "Diagnostics"
        : "General";

export default function ServicesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState<any>(emptyForm);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const pageSize = 5;

  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const data = await staffApi.servicesAll();
      setRows(data);
      setSelectedId((current) => current || data[0]?.id || "");
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to load services.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        const haystack = `${row.name} ${row.description || ""}`.toLowerCase();
        return (
          haystack.includes(search.toLowerCase()) &&
          (availability === "all" ||
            availability === (row.is_active ? "active" : "inactive"))
        );
      }),
    [rows, search, availability],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const selected = creating
    ? form
    : rows.find((row) => row.id === selectedId) || filtered[0];
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);
  useEffect(() => {
    if (!creating && selected)
      setForm({
        name: selected.name,
        description: selected.description || "",
        estimated_duration_minutes: selected.estimated_duration_minutes,
        is_active: selected.is_active,
      });
  }, [selectedId, rows, creating]);

  const beginCreate = () => {
    setCreating(true);
    setForm(emptyForm);
    setError("");
    setSuccess("");
  };
  const save = async () => {
    if (!form.name.trim() || Number(form.estimated_duration_minutes) < 15) {
      setError("Enter a service name and a duration of at least 15 minutes.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      if (creating) {
        const created = await staffApi.createService({
          ...form,
          name: form.name.trim(),
          estimated_duration_minutes: Number(form.estimated_duration_minutes),
        });
        setCreating(false);
        setSelectedId(created.id);
        setSuccess("Service created.");
      } else {
        await staffApi.updateService(selected.id, {
          ...form,
          name: form.name.trim(),
          estimated_duration_minutes: Number(form.estimated_duration_minutes),
        });
        setSuccess(`${form.name} saved.`);
      }
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to save service.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role="admin" active="Services">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A04 / owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Service catalog
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage bookable services and duration rules. Historical jobs keep
              their original service details.
            </p>
          </div>
          <button
            type="button"
            onClick={beginCreate}
            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
          >
            + Add service
          </button>
        </div>
        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
            {success}
          </div>
        )}
        <section className="mt-7 grid gap-3 md:grid-cols-2">
          <label className="text-[11px] font-bold text-slate-500">
            Search services
            <input
              aria-label="Search services"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
              placeholder="Search service name or description"
            />
          </label>
          <label className="text-[11px] font-bold text-slate-500">
            Availability
            <select
              aria-label="Filter service availability"
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">Active & inactive</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </label>
        </section>
        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,.75fr)]">
          <div className="sf-card overflow-hidden">
            <div className="p-5">
              <h2 className="text-sm font-bold">Services</h2>
              <p className="mt-1 text-xs text-slate-500">
                {rows.length} services ·{" "}
                {rows.filter((row) => row.is_active).length} active ·{" "}
                {rows.filter((row) => !row.is_active).length} inactive
              </p>
            </div>
            <div className="hidden grid-cols-[1.4fr_1fr_120px_100px] gap-3 bg-slate-50 px-5 py-3 text-[10px] font-bold text-slate-500 md:grid">
              <span>SERVICE</span>
              <span>CATEGORY</span>
              <span>DURATION</span>
              <span>STATE</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-slate-500">
                Loading services...
              </div>
            ) : paginated.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                No services match the selected filters.
              </div>
            ) : (
              paginated.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  onClick={() => {
                    setCreating(false);
                    setSelectedId(row.id);
                  }}
                  className={`grid w-full grid-cols-1 gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs md:grid-cols-[1.4fr_1fr_120px_100px] md:items-center ${selected?.id === row.id && !creating ? "bg-blue-50" : "bg-white"} hover:bg-blue-50`}
                >
                  <span className="font-bold text-blue-600">
                    {row.name}
                    <small className="mt-1 block font-normal text-slate-500">
                      {row.description || "No description recorded"}
                    </small>
                  </span>
                  <span>{categoryFor(row.name)}</span>
                  <span>{row.estimated_duration_minutes} min</span>
                  <span
                    className={
                      row.is_active
                        ? "sf-status sf-status-success"
                        : "sf-status"
                    }
                  >
                    {row.is_active ? "Active" : "Inactive"}
                  </span>
                </button>
              ))
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
              <span className="text-slate-500">
                Showing {filtered.length ? (page - 1) * pageSize + 1 : 0}–
                {Math.min(page * pageSize, filtered.length)} of{" "}
                {filtered.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">
                  Page {page} of {pageCount}
                </span>
                <button
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() =>
                    setPage((value) => Math.min(pageCount, value + 1))
                  }
                  className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
          <aside className="sf-card p-5">
            <h2 className="text-lg font-bold">
              {creating ? "Add service" : "Edit service"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {creating
                ? "New bookable service"
                : selected
                  ? `Selected · ${selected.name}`
                  : "Select a service to edit its details."}
            </p>
            {(creating || selected) && (
              <>
                <span
                  className={`mt-4 inline-flex ${form.is_active ? "sf-status sf-status-success" : "sf-status"}`}
                >
                  {form.is_active
                    ? "Active · Bookable"
                    : "Inactive · Hidden from bookings"}
                </span>
                <label className="mt-5 block text-xs font-bold text-slate-600">
                  Service name *
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
                <label className="mt-4 block text-xs font-bold text-slate-600">
                  Category
                  <div className="sf-input mt-2 w-full p-3 text-sm text-slate-600">
                    {categoryFor(form.name)}
                  </div>
                </label>
                <label className="mt-4 block text-xs font-bold text-slate-600">
                  Description
                  <textarea
                    rows={4}
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
                <label className="mt-4 block text-xs font-bold text-slate-600">
                  Estimated duration *
                  <input
                    type="number"
                    min={15}
                    value={form.estimated_duration_minutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        estimated_duration_minutes: Number(e.target.value),
                      })
                    }
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
                <p className="mt-2 text-[11px] text-slate-500">
                  Used for appointment availability and capacity checks.
                </p>
                <label className="mt-4 flex items-center justify-between text-xs font-bold text-slate-600">
                  Available for new bookings
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) =>
                      setForm({ ...form, is_active: e.target.checked })
                    }
                    className="h-5 w-5 accent-blue-600"
                  />
                </label>
                <div className="mt-5 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                  Service descriptions are customer-visible. Repair estimates
                  and approvals are handled on the job record.
                </div>
                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    onClick={save}
                    disabled={saving}
                    className="sf-primary flex-1 rounded-lg px-3 py-2.5 text-xs font-bold"
                  >
                    {saving ? "Saving..." : "Save service"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setSuccess("");
                    }}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold"
                  >
                    Cancel
                  </button>
                </div>
                <p className="mt-4 text-[11px] leading-5 text-slate-500">
                  Inactive services preserve appointment and repair history but
                  are hidden from new customer bookings.
                </p>
              </>
            )}
          </aside>
        </section>
        <section className="sf-card mt-5 p-5">
          <h2 className="text-sm font-bold">Booking validation</h2>
          <p className="mt-1 text-xs text-slate-500">
            How service settings are applied
          </p>
          <div className="mt-4 space-y-3 text-xs">
            <Detail
              label="Duration"
              value="Reserves service capacity for the full estimated time"
            />
            <Detail
              label="Working hours"
              value="Must fit before lunch closure or end of day"
            />
            <Detail
              label="Approval"
              value="A bookable service does not authorize extra repair work"
            />
          </div>
        </section>
      </main>
    </StaffFrame>
  );
}
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-500">{label}</span>
      <b className="text-right text-slate-800">{value}</b>
    </div>
  );
}
