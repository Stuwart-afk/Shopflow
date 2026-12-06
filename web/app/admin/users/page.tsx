'use client';

import { FormEvent, useEffect, useState } from 'react';
import { staffApi } from '@/lib/api';
import StaffFrame from '@/components/StaffFrame';

const roles = ['customer', 'service_advisor', 'mechanic', 'vehicle_inspector', 'admin'] as const;

type StaffRole = 'admin' | 'service_advisor' | 'mechanic' | 'vehicle_inspector';

export default function UsersPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'service_advisor' as StaffRole });

  const load = async () => {
    setLoading(true);
    try { setError(''); setRows(await staffApi.users()); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to load users.'); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const createStaff = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true); setError(''); setSuccess('');
    try { await staffApi.createStaff(form); setForm({ name: '', email: '', password: '', role: 'service_advisor' }); setSuccess('Staff account created successfully.'); await load(); }
    catch (e: any) { setError(Array.isArray(e?.response?.data?.message) ? e.response.data.message.join(', ') : e?.response?.data?.message || 'Unable to create staff account.'); }
    finally { setCreating(false); }
  };

  const save = async (row: any) => {
    setSavingId(row.id); setError(''); setSuccess('');
    try { await staffApi.updateUser(row.id, { role: row.role, is_active: row.is_active }); setSuccess(`${row.name}'s access was updated.`); await load(); }
    catch (e: any) { setError(e?.response?.data?.message || 'Unable to update user.'); }
    finally { setSavingId(''); }
  };

  return <StaffFrame role="admin" active="Users & roles"><main className="min-h-screen bg-slate-100 p-5 text-slate-800 lg:p-10">
    <a href="/admin/dashboard" className="text-sm font-bold text-blue-600">← Back to dashboard</a>
    <h1 className="mt-6 text-3xl font-bold">Users & roles</h1><p className="mt-1 text-sm text-slate-500">Manage account roles and access status across the shared ShopFlow system.</p>
    {error && <p className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {success && <p className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm"><h2 className="font-bold">Create staff account</h2><p className="mt-1 text-xs text-slate-500">Create an administrator, service advisor, mechanic, or vehicle inspector account without direct database access.</p><form onSubmit={createStaff} className="mt-4 grid gap-3 md:grid-cols-5"><input required className="rounded-lg border border-slate-200 p-3 text-sm" placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input required type="email" className="rounded-lg border border-slate-200 p-3 text-sm" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /><input required minLength={8} type="password" className="rounded-lg border border-slate-200 p-3 text-sm" placeholder="Temporary password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><select className="rounded-lg border border-slate-200 p-3 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>{(['service_advisor', 'mechanic', 'vehicle_inspector', 'admin'] as StaffRole[]).map((role) => <option key={role} value={role}>{role}</option>)}</select><button disabled={creating} className="rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{creating ? 'Creating...' : 'Create account'}</button></form></section>
    <div className="mt-8 overflow-x-auto rounded-2xl bg-white shadow-sm"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Name</th><th className="p-4">Email</th><th className="p-4">Role</th><th className="p-4">Access</th><th className="p-4">Action</th></tr></thead><tbody>{loading ? <tr><td className="p-6 text-slate-500" colSpan={5}>Loading users...</td></tr> : rows.map((row) => <tr className="border-t border-slate-100" key={row.id}><td className="p-4 font-semibold">{row.name}</td><td className="p-4">{row.email}</td><td className="p-4"><select value={row.role} onChange={(e) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, role: e.target.value } : item))} className="rounded border border-slate-200 p-2">{roles.map((role) => <option key={role}>{role}</option>)}</select></td><td className="p-4"><button onClick={() => setRows((current) => current.map((item) => item.id === row.id ? { ...item, is_active: !item.is_active } : item))} className={`rounded-full px-3 py-1 text-xs font-bold ${row.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{row.is_active ? 'Active' : 'Inactive'}</button></td><td className="p-4"><button disabled={savingId === row.id} onClick={() => save(row)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{savingId === row.id ? 'Saving...' : 'Save'}</button></td></tr>)}{!loading && rows.length === 0 && <tr><td className="p-6 text-slate-500" colSpan={5}>No users found.</td></tr>}</tbody></table></div>
  </main></StaffFrame>;
}
