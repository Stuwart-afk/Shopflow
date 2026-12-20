"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Money,
  type Part,
  type PriceHistoryEntry,
  type Service,
  type ServiceCategory,
} from "@/lib/types";
import StaffFrame from "@/components/StaffFrame";

type Tab = "services" | "parts" | "categories";

interface CatalogRecord {
  id: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  category_id?: string;
  category?: ServiceCategory | null;
  labor_price?: Money;
  estimated_duration_minutes?: number;
  part_number?: string | null;
  unit_price?: Money;
  image_url?: string | null;
  _count?: { services?: number };
}

interface CatalogForm {
  name: string;
  category_id: string;
  description: string;
  labor_price: string;
  estimated_duration_minutes: number;
  part_number: string;
  unit_price: string;
  is_active: boolean;
  image_url: string;
}

const blankForm: CatalogForm = {
  name: "",
  category_id: "",
  description: "",
  labor_price: "0.00",
  estimated_duration_minutes: 60,
  part_number: "",
  unit_price: "0.00",
  is_active: true,
  image_url: "",
};

export default function ServicesPage() {
  const [tab, setTab] = useState<Tab>("services");
  const [services, setServices] = useState<Service[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [form, setForm] = useState<CatalogForm>(blankForm);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [history, setHistory] = useState<PriceHistoryEntry[] | null>(null);
  const [historyTitle, setHistoryTitle] = useState("");
  const [priceDialog, setPriceDialog] = useState<CatalogRecord | null>(null);
  const [priceReason, setPriceReason] = useState("");
  const [priceError, setPriceError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const [serviceData, partData, categoryData] = await Promise.all([
        staffApi.servicesAll(), staffApi.partsAll(), staffApi.serviceCategoriesAll(),
      ]);
      setServices(serviceData); setParts(partData); setCategories(categoryData);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load catalog data."));
    } finally { setLoading(false); }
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

  const source: CatalogRecord[] = tab === "services" ? services : tab === "parts" ? parts : categories;
  const filtered = useMemo(() => source.filter((row) => {
    const haystack = `${row.name} ${row.description || ""} ${row.part_number || ""}`.toLowerCase();
    const matchesSearch = haystack.includes(search.toLowerCase());
    const matchesStatus = status === "all" || (row.is_active ? "active" : "inactive") === status;
    const matchesCategory = tab !== "services" || categoryFilter === "all" || row.category_id === categoryFilter;
    return matchesSearch && matchesStatus && matchesCategory;
  }).sort((a, b) => sort === "status" ? Number(b.is_active) - Number(a.is_active) : String(a.name).localeCompare(String(b.name))), [source, search, status, categoryFilter, sort, tab]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selected = source.find((row) => row.id === selectedId);

  const beginCreate = () => {
    setCreating(true); setSelectedId(""); setError(""); setSuccess("");
    setForm({
      ...blankForm,
      category_id: tab === "services" ? categories[0]?.id || "" : "",
    });
  };
  const selectRow = (row: CatalogRecord) => {
    setCreating(false); setSelectedId(row.id); setError("");
    setForm({
      ...blankForm,
      name: row.name,
      category_id: row.category_id || "",
      description: row.description || "",
      labor_price: String(row.labor_price || "0.00"),
      estimated_duration_minutes: row.estimated_duration_minutes ?? 60,
      part_number: row.part_number || "",
      unit_price: String(row.unit_price || "0.00"),
      is_active: Boolean(row.is_active),
      image_url: row.image_url || "",
    });
  };
  const validMoney = (value: unknown) => /^\d+(\.\d{1,2})?$/.test(String(value));
  const save = async () => {
    if (!form.name?.trim()) return setError("Name is required.");
    const activeLaborPrice = creating ? form.labor_price : (selected?.labor_price ?? form.labor_price);
    const activeUnitPrice = creating ? form.unit_price : (selected?.unit_price ?? form.unit_price);
    if (tab === "services" && (!form.category_id || !validMoney(activeLaborPrice) || Number(form.estimated_duration_minutes) < 15)) return setError("Choose a category, enter a valid price, and use at least 15 minutes.");
    if (tab === "parts" && !validMoney(activeUnitPrice)) return setError("Enter a valid unit price with up to two decimals.");
    setSaving(true); setError(""); setSuccess("");
    try {
      if (tab === "services") {
        const payload = {
          name: form.name.trim(),
          category_id: form.category_id,
          description: form.description?.trim() || undefined,
          labor_price: String(activeLaborPrice),
          estimated_duration_minutes: Number(form.estimated_duration_minutes),
          image_url: form.image_url?.trim() || undefined,
          is_active: Boolean(form.is_active),
        };
        if (creating) {
          await staffApi.createService(payload);
        } else {
          await staffApi.updateService(selectedId, payload);
        }
      } else if (tab === "parts") {
        const payload = {
          name: form.name.trim(),
          description: form.description?.trim() || undefined,
          part_number: form.part_number?.trim() || undefined,
          unit_price: String(activeUnitPrice),
          image_url: form.image_url?.trim() || undefined,
          is_active: Boolean(form.is_active),
        };
        if (creating) {
          await staffApi.createPart(payload);
        } else {
          await staffApi.updatePart(selectedId, payload);
        }
      } else {
        const payload = {
          name: form.name.trim(),
          description: form.description?.trim() || undefined,
          is_active: Boolean(form.is_active),
        };
        if (creating) {
          await staffApi.createServiceCategory(payload);
        } else {
          await staffApi.updateServiceCategory(selectedId, payload);
        }
      }
      setCreating(false); setSuccess(`${tab.slice(0, -1)} ${creating ? "created" : "saved"}.`); await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to save catalog record."));
    } finally { setSaving(false); }
  };
  const bulkStatus = async (is_active: boolean) => {
    if (!selectedIds.length) return;
    setSaving(true); setError("");
    try {
      for (const id of selectedIds) {
        const row = source.find((item) => item.id === id); if (!row) continue;
        if (tab === "services") await staffApi.updateService(id, { name: row.name, category_id: row.category_id || "", description: row.description || undefined, labor_price: String(row.labor_price ?? "0.00"), estimated_duration_minutes: row.estimated_duration_minutes ?? 60, image_url: row.image_url || undefined, is_active });
        if (tab === "parts") await staffApi.updatePart(id, { name: row.name, description: row.description || undefined, part_number: row.part_number || undefined, unit_price: String(row.unit_price ?? "0.00"), image_url: row.image_url || undefined, is_active });
        if (tab === "categories") await staffApi.updateServiceCategory(id, { name: row.name, description: row.description || undefined, is_active });
      }
      setSelectedIds([]); setSuccess(`${selectedIds.length} record(s) updated.`); await load();
    } catch (e: unknown) { setError(getErrorMessage(e, "Bulk update failed.")); } finally { setSaving(false); }
  };
  const showHistory = async (row: CatalogRecord) => {
    try { const data = tab === "services" ? await staffApi.servicePriceHistory(row.id) : await staffApi.partPriceHistory(row.id); setHistory(data); setHistoryTitle(`${row.name} price history`); } catch (e: unknown) { setError(getErrorMessage(e, "Unable to load price history.")); }
  };
  const changePrice = async () => {
    const newPrice = tab === "services" ? form.labor_price : form.unit_price;
    if (!priceDialog) return;
    if (!validMoney(newPrice)) return setPriceError("You need to enter a valid new price (up to 2 decimal places).");
    if (!priceReason.trim()) return setPriceError("You need to add a valid reason for changing the price.");
    setPriceError("");
    try { if (tab === "services") await staffApi.changeServicePrice(priceDialog.id, { price: String(newPrice), reason: priceReason.trim() }); else await staffApi.changePartPrice(priceDialog.id, { price: String(newPrice), reason: priceReason.trim() }); setPriceDialog(null); setPriceReason(""); setPriceError(""); setSuccess("Price changed and recorded in immutable history."); await load(); } catch (e: unknown) { setPriceError(getErrorMessage(e, "Unable to change price.")); }
  };

  const money = (row: CatalogRecord) => tab === "services" ? `₱${Number(row.labor_price || 0).toFixed(2)}` : `₱${Number(row.unit_price || 0).toFixed(2)}`;
  const activeCount = source.filter((row) => row.is_active).length;
  const inactiveCount = source.length - activeCount;
  return <StaffFrame role="admin" active="Services"><main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
    <div className="flex flex-wrap items-end justify-between gap-5"><div><div className="sf-kicker">A04 / owner operations</div><h1 className="mt-2 text-3xl font-bold tracking-tight">Catalog management</h1><p className="mt-2 text-sm text-slate-500">Admin-only management for bookable services, parts, and service categories.</p></div><div className="flex flex-wrap gap-2"><button onClick={beginCreate} className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold">+ Add {tab === "services" ? "service" : tab === "parts" ? "part" : "category"}</button></div></div>
    {error && <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <div className="mt-7 flex flex-wrap gap-2">{(["services", "parts", "categories"] as Tab[]).map((item) => <button key={item} onClick={() => { setTab(item); setCreating(false); setSelectedId(""); setPage(1); setSelectedIds([]); }} className={`rounded-lg px-4 py-2 text-xs font-bold capitalize transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${tab === item ? "bg-blue-600 text-white shadow-sm" : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"}`}>{item}</button>)}</div>
    <section className="mt-4 grid gap-3 sm:grid-cols-3"><Kpi label={`Total ${tab}`} value={source.length} tone="blue" /><Kpi label="Active" value={activeCount} tone="green" /><Kpi label="Inactive" value={inactiveCount} tone="amber" /></section>
    <section className={`mt-4 grid gap-3 ${tab === "services" ? "md:grid-cols-[minmax(0,1.5fr)_180px_150px_220px]" : "md:grid-cols-[minmax(0,1.5fr)_180px_150px]"}`}><label className="text-xs font-bold text-slate-500">Search<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); setSelectedIds([]); }} className="sf-input mt-2 w-full p-3 text-sm" placeholder={`Search ${tab}`} /></label><label className="text-xs font-bold text-slate-500">Status<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); setSelectedIds([]); }} className="sf-input mt-2 w-full p-3 text-sm"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label><label className="text-xs font-bold text-slate-500">Sort<select value={sort} onChange={(e) => setSort(e.target.value)} className="sf-input mt-2 w-full p-3 text-sm"><option value="name">Name</option><option value="status">Status</option></select></label>{tab === "services" && <label className="text-xs font-bold text-slate-500">Category<select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); setSelectedIds([]); }} className="sf-input mt-2 w-full p-3 text-sm"><option value="all">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}</section>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs"><span className="text-slate-500">{filtered.length} matching records{selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ""}</span>{selectedIds.length > 0 ? <div className="flex flex-wrap items-center gap-2"><button disabled={saving} onClick={() => bulkStatus(true)} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40">Activate ({selectedIds.length})</button><button disabled={saving} onClick={() => bulkStatus(false)} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-bold text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-40">Deactivate ({selectedIds.length})</button><button disabled={saving} onClick={() => setSelectedIds([])} className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40">Clear</button></div> : <span className="text-slate-400">Select rows to bulk activate or deactivate</span>}</div>
    <section className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,.75fr)]"><div className="sf-card overflow-hidden"><div className="hidden grid-cols-[44px_1.5fr_1fr_130px_100px] gap-3 border-l-4 border-l-transparent bg-slate-50 px-5 py-3 text-xs font-bold text-slate-500 md:grid"><div className="flex items-center justify-center"><input type="checkbox" aria-label="Select all visible rows" checked={visible.length > 0 && visible.every((row) => selectedIds.includes(row.id))} onChange={(e) => { const visibleIds = visible.map((row) => row.id); setSelectedIds(e.target.checked ? Array.from(new Set([...selectedIds, ...visibleIds])) : selectedIds.filter((id) => !visibleIds.includes(id))); }} className="h-4 w-4 cursor-pointer accent-blue-600" /></div><span>NAME / DESCRIPTION</span><span>{tab === "services" ? "CATEGORY" : tab === "parts" ? "SKU" : "SERVICES"}</span><span>PRICE</span><span>STATUS</span></div>{loading ? <div className="p-8 text-sm text-slate-500">Loading catalog...</div> : visible.length === 0 ? <div className="p-8 text-sm text-slate-500">No {tab} match the selected filters.</div> : visible.map((row) => { const isSelected = selectedId === row.id && !creating; return <div key={row.id} role="button" tabIndex={0} onClick={() => selectRow(row)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectRow(row); } }} className={`grid cursor-pointer grid-cols-[44px_1fr] gap-3 border-t border-slate-100 border-l-4 px-5 py-4 text-left text-xs transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 md:grid-cols-[44px_1.5fr_1fr_130px_100px] md:items-center ${isSelected ? "border-l-blue-600 bg-blue-50/90" : "border-l-transparent bg-white hover:bg-slate-50"}`}><div onClick={(e) => e.stopPropagation()} className="flex items-center justify-center"><input type="checkbox" aria-label={`Select ${row.name}`} checked={selectedIds.includes(row.id)} onChange={(e) => setSelectedIds(e.target.checked ? [...selectedIds, row.id] : selectedIds.filter((id) => id !== row.id))} className="h-4 w-4 cursor-pointer accent-blue-600" /></div><div className="min-w-0 font-bold text-blue-600">{row.name}<small className="mt-1 block truncate font-normal text-slate-500">{row.description || "No description recorded"}</small></div><div className="text-slate-600">{tab === "services" ? row.category?.name || "Uncategorized" : tab === "parts" ? row.part_number || "No SKU" : `${row._count?.services || 0} services`}</div><span className="font-semibold text-slate-700">{tab === "categories" ? "—" : money(row)}</span><span className={row.is_active ? "sf-status sf-status-success" : "sf-status"}>{row.is_active ? "Active" : "Inactive"}</span></div>; })}<div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs"><span className="text-slate-500">Showing {filtered.length ? (safePage - 1) * pageSize + 1 : 0}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length}</span><div className="flex flex-wrap items-center gap-2"><select aria-label="Rows per page" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); setSelectedIds([]); }} className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600"><option value={10}>10 / page</option><option value={25}>25 / page</option><option value={50}>50 / page</option><option value={100}>100 / page</option></select><button disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="rounded border bg-white px-3 py-1.5 font-bold transition-colors hover:bg-slate-100 disabled:opacity-40">Previous</button><span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">{safePage} / {pageCount}</span><button disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)} className="rounded border bg-white px-3 py-1.5 font-bold transition-colors hover:bg-slate-100 disabled:opacity-40">Next</button></div></div></div>
    <aside className="sf-card p-5 transition-all duration-200 ease-out"><h2 className="text-lg font-bold">{creating ? `Add ${tab.slice(0, -1)}` : `Edit ${tab.slice(0, -1)}`}</h2>{(creating || selected) ? <><label className="mt-5 block text-xs font-bold text-slate-600">Name *<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="sf-input mt-2 w-full p-3 text-sm" /></label>{tab === "services" && <><label className="mt-4 block text-xs font-bold text-slate-600">Category *<select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="sf-input mt-2 w-full p-3 text-sm"><option value="">Select category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><Field label="Fixed labor price (PHP)" value={form.labor_price} disabled={!creating} hint={!creating ? "Use \"Change price with reason\" below to update price." : undefined} onChange={(value) => setForm({ ...form, labor_price: value })} />{!creating && selected && Number(selected.estimated_duration_minutes)!==Number(form.estimated_duration_minutes)&&<p role="status" className="rounded-xl bg-blue-50 text-blue-900 p-3 mt-4 text-sm">New bookings change from {selected.estimated_duration_minutes} to {form.estimated_duration_minutes} minutes. Existing reservations keep their booked duration, even when moved.</p>}<Field label="Estimated duration (minutes)" value={String(form.estimated_duration_minutes)} onChange={(value) => setForm({ ...form, estimated_duration_minutes: Number(value) })} /></>}{tab === "parts" && <><Field label="Part number / SKU" value={form.part_number || ""} onChange={(value) => setForm({ ...form, part_number: value })} /><Field label="Fixed unit price (PHP)" value={form.unit_price} disabled={!creating} hint={!creating ? "Use \"Change price with reason\" below to update price." : undefined} onChange={(value) => setForm({ ...form, unit_price: value })} /></>}<label className="mt-4 block text-xs font-bold text-slate-600">Description<textarea rows={4} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} className="sf-input mt-2 w-full p-3 text-sm" /></label><label className="mt-4 flex items-center justify-between text-xs font-bold text-slate-600">Active<input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5 accent-blue-600" /></label><div className="mt-5 flex gap-2"><button disabled={saving} onClick={save} className="sf-primary flex-1 rounded-lg px-3 py-2.5 text-xs font-bold transition-opacity disabled:opacity-60">{saving ? "Saving..." : "Save changes"}</button><button onClick={() => { setCreating(false); setSelectedId(""); setError(""); }} className="rounded-lg border px-4 py-2.5 text-xs font-bold transition-colors hover:bg-slate-50">Cancel</button></div>{!creating && selected && tab !== "categories" && <><button onClick={() => showHistory(selected)} className="mt-4 w-full rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-50">View immutable price history</button><button onClick={() => { setPriceDialog(selected); setPriceReason(""); setPriceError(""); setForm({ ...form, ...(tab === "services" ? { labor_price: String(selected.labor_price ?? "0.00") } : { unit_price: String(selected.unit_price ?? "0.00") }) }); }} className="mt-2 w-full rounded-lg border border-amber-200 px-3 py-2 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-50">Change price with reason</button></>}</> : <p className="mt-4 text-sm text-slate-500">Select a row or add a new catalog record.</p>}</aside></section>
    </main>{success && <Dialog title="Success" onClose={() => setSuccess("")}><div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{success.charAt(0).toUpperCase() + success.slice(1)}</div><button onClick={() => setSuccess("")} className="sf-primary mt-5 w-full rounded-lg px-4 py-2.5 text-xs font-bold">OK</button></Dialog>}{history && <Dialog title={historyTitle} onClose={() => setHistory(null)}><div className="space-y-3">{history.length ? history.map((item) => <div key={item.id} className="rounded-lg border border-slate-100 p-3 text-xs"><div className="flex justify-between font-bold"><span>₱{item.previous_price} → ₱{item.new_price}</span><span>{new Date(item.effective_at || item.created_at || 0).toLocaleString()}</span></div><p className="mt-1 text-slate-500">{item.reason}</p><p className="mt-1 text-slate-400">Changed by {item.actor?.name || item.changed_by}</p></div>) : <p className="text-sm text-slate-500">No price history found.</p>}</div></Dialog>}{priceDialog && <Dialog title={`Change price: ${priceDialog.name}`} dismissOnBackdrop={false} onClose={() => { setPriceDialog(null); setPriceError(""); }}>{priceError && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">{priceError}</div>}<label className="block text-xs font-bold text-slate-600">New price<input value={tab === "services" ? form.labor_price : form.unit_price} onChange={(e) => { if (priceError) setPriceError(""); setForm({ ...form, ...(tab === "services" ? { labor_price: e.target.value } : { unit_price: e.target.value }) }); }} className="sf-input mt-2 w-full p-3 text-sm" /></label><label className="mt-4 block text-xs font-bold text-slate-600">Reason required<textarea value={priceReason} onChange={(e) => { if (priceError) setPriceError(""); setPriceReason(e.target.value); }} className="sf-input mt-2 w-full p-3 text-sm" placeholder="Why is this price changing?" /></label><button onClick={changePrice} className="sf-primary mt-5 w-full rounded-lg px-3 py-2.5 text-xs font-bold">Confirm price change</button></Dialog>}</StaffFrame>;
}
function Field({ label, value, onChange, disabled, hint }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean; hint?: string }) { return <label className="mt-4 block text-xs font-bold text-slate-600">{label}<input value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="sf-input mt-2 w-full p-3 text-sm disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500" />{hint && <span className="mt-1 block text-[11px] font-normal text-slate-400">{hint}</span>}</label>; }
function Kpi({ label, value, tone }: { label: string; value: number; tone: "blue" | "green" | "amber" }) { const tones = { blue: "bg-blue-50 text-blue-700", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700" }; return <div className="sf-card flex items-center justify-between p-4"><span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{label}</span><span className={`rounded-lg px-3 py-1.5 text-xl font-bold ${tones[tone]}`}>{value}</span></div>; }
function Dialog({ title, onClose, dismissOnBackdrop = true, children }: { title: string; onClose: () => void; dismissOnBackdrop?: boolean; children: ReactNode }) { return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" onClick={() => { if (dismissOnBackdrop) onClose(); }}><div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose} className="text-xl text-slate-400">×</button></div><div className="mt-5">{children}</div></div></div>; }
