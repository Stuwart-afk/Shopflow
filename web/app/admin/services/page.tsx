'use client';

import { useEffect, useState } from 'react';
import { staffApi } from '@/lib/api';

const emptyForm = { name: '', description: '', estimated_duration_minutes: 60 };

export default function ServicesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => { setLoading(true); try { setError(''); setRows(await staffApi.servicesAll()); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to load services.'); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.name.trim() || Number(form.estimated_duration_minutes) < 15) { setError('Enter a service name and a duration of at least 15 minutes.'); return; }
    setCreating(true); setError(''); setSuccess('');
    try { await staffApi.createService({ ...form, name: form.name.trim(), estimated_duration_minutes: Number(form.estimated_duration_minutes) }); setForm(emptyForm); setSuccess('Service created.'); await load(); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to create service.'); } finally { setCreating(false); }
  };

  const save = async (row: any) => {
    setSaving(row.id); setError(''); setSuccess('');
    try { await staffApi.updateService(row.id, { name: row.name.trim(), description: row.description || undefined, estimated_duration_minutes: Number(row.estimated_duration_minutes), is_active: row.is_active }); setSuccess(`${row.name} updated.`); await load(); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to update service.'); } finally { setSaving(''); }
  };

  return <main className="min-h-screen bg-slate-100 p-5 text-slate-800 lg:p-10"><a href="/admin/dashboard" className="text-sm font-bold text-blue-600">← Back to dashboard</a><h1 className="mt-6 text-3xl font-bold">Service catalog</h1><p className="mt-1 text-sm text-slate-500">Manage the services customers can book.</p>{error && <p className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}{success && <p className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm"><h2 className="font-bold">Add service</h2><div className="mt-3 grid gap-3 md:grid-cols-3"><input className="rounded-lg border border-slate-200 p-3" placeholder="Service name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input className="rounded-lg border border-slate-200 p-3" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /><input className="rounded-lg border border-slate-200 p-3" type="number" min={15} value={form.estimated_duration_minutes} onChange={(e) => setForm({ ...form, estimated_duration_minutes: Number(e.target.value) })} /></div><button disabled={creating} onClick={create} className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{creating ? 'Adding...' : 'Add service'}</button></section>
    <section className="mt-5 overflow-x-auto rounded-2xl bg-white shadow-sm"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Service</th><th className="p-4">Description</th><th className="p-4">Duration</th><th className="p-4">Status</th><th className="p-4">Action</th></tr></thead><tbody>{loading ? <tr><td className="p-6 text-slate-500" colSpan={5}>Loading services...</td></tr> : rows.map((row) => <tr className="border-t border-slate-100" key={row.id}><td className="p-4"><input className="w-full rounded border border-slate-200 p-2 font-bold" value={row.name} onChange={(e) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, name: e.target.value } : item))} /></td><td className="p-4"><input className="w-full rounded border border-slate-200 p-2" value={row.description || ''} onChange={(e) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, description: e.target.value } : item))} /></td><td className="p-4"><input className="w-28 rounded border border-slate-200 p-2" type="number" min={15} value={row.estimated_duration_minutes} onChange={(e) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, estimated_duration_minutes: Number(e.target.value) } : item))} /></td><td className="p-4"><button onClick={() => setRows((current) => current.map((item) => item.id === row.id ? { ...item, is_active: !item.is_active } : item))} className={`rounded-full px-3 py-1 text-xs font-bold ${row.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{row.is_active ? 'Active' : 'Inactive'}</button></td><td className="p-4"><button disabled={saving === row.id} onClick={() => save(row)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{saving === row.id ? 'Saving...' : 'Save changes'}</button></td></tr>)}{!loading && rows.length === 0 && <tr><td className="p-6 text-slate-500" colSpan={5}>No services found.</td></tr>}</tbody></table></section>
  </main>;
}
