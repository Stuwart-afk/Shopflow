'use client';

import { useEffect, useState } from 'react';
import { staffApi } from '@/lib/api';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const defaults = (day_of_week: number) => ({ day_of_week, open_time: '08:00', close_time: '17:00', capacity: 4, is_closed: day_of_week === 0 });

export default function SettingsPage() {
  const [hours, setHours] = useState<any[]>([]);
  const [closed, setClosed] = useState<any[]>([]);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => { setLoading(true); try { setError(''); const [h, c] = await Promise.all([staffApi.operatingHours(), staffApi.closedDays()]); setHours(h); setClosed(c); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to load workshop settings.'); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const rowFor = (i: number) => hours.find((item) => item.day_of_week === i) || defaults(i);
  const updateRow = (i: number, patch: any) => setHours((current) => [...current.filter((item) => item.day_of_week !== i), { ...rowFor(i), ...patch }]);
  const save = async (row: any) => { if (row.open_time >= row.close_time || Number(row.capacity) < 0) { setError('Closing time must be after opening time and capacity cannot be negative.'); return; } setSaving(row.day_of_week); setError(''); setSuccess(''); try { await staffApi.saveOperatingHour({ ...row, day_of_week: Number(row.day_of_week), capacity: Number(row.capacity) }); setSuccess(`${days[row.day_of_week]} settings saved.`); await load(); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to save operating hours.'); } finally { setSaving(null); } };
  const addClosed = async () => { if (!date) return; try { setError(''); await staffApi.addClosedDay({ date, reason }); setDate(''); setReason(''); setSuccess('Closed day added.'); await load(); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to add closed day.'); } };
  const removeClosed = async (id: string) => { try { setError(''); await staffApi.removeClosedDay(id); setSuccess('Closed day removed.'); await load(); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to remove closed day.'); } };

  return <main className="min-h-screen bg-slate-100 p-5 text-slate-800 lg:p-10"><a href="/admin/dashboard" className="text-sm font-bold text-blue-600">← Back to dashboard</a><h1 className="mt-6 text-3xl font-bold">Workshop settings</h1><p className="mt-1 text-sm text-slate-500">Configure operating hours, daily capacity, and closed dates.</p>{error && <p className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}{success && <p className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm"><h2 className="font-bold">Operating hours and capacity</h2>{loading ? <p className="mt-4 text-sm text-slate-500">Loading settings...</p> : <div className="mt-4 space-y-3">{days.map((day, i) => { const row = rowFor(i); return <div className="grid items-center gap-2 rounded-lg border border-slate-100 p-3 md:grid-cols-[1fr_120px_120px_100px_100px_80px]" key={day}><span className="font-semibold">{day}</span><input aria-label={`${day} opening time`} type="time" className="rounded border p-2" value={row.open_time} disabled={row.is_closed} onChange={(e) => updateRow(i, { open_time: e.target.value })} /><input aria-label={`${day} closing time`} type="time" className="rounded border p-2" value={row.close_time} disabled={row.is_closed} onChange={(e) => updateRow(i, { close_time: e.target.value })} /><input aria-label={`${day} capacity`} className="rounded border p-2" type="number" min={0} value={row.capacity} disabled={row.is_closed} onChange={(e) => updateRow(i, { capacity: Number(e.target.value) })} /><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={Boolean(row.is_closed)} onChange={(e) => updateRow(i, { is_closed: e.target.checked })} /> Closed</label><button disabled={saving === i} onClick={() => save(row)} className="rounded bg-blue-600 px-2 py-2 text-xs font-bold text-white disabled:opacity-60">{saving === i ? 'Saving' : 'Save'}</button></div>; })}</div>}</section>
    <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm"><h2 className="font-bold">Closed dates</h2><div className="mt-3 flex flex-wrap gap-2"><input className="rounded border p-2" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><input className="rounded border p-2" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /><button onClick={addClosed} className="rounded bg-blue-600 px-3 py-2 text-xs font-bold text-white">Add closed day</button></div><div className="mt-4 space-y-2">{closed.length === 0 ? <p className="text-sm text-slate-500">No closed dates configured.</p> : closed.map((row) => <div className="flex justify-between rounded border p-3 text-sm" key={row.id}><span>{new Date(row.date).toLocaleDateString()} · {row.reason || 'Closed'}</span><button onClick={() => removeClosed(row.id)} className="font-semibold text-red-600">Remove</button></div>)}</div></section>
  </main>;
}
