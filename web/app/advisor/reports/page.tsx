'use client';

import { useCallback, useEffect, useState } from 'react';
import { staffApi } from '@/lib/api';
import StaffFrame from '@/components/StaffFrame';

const metrics = [['Appointments', 'appointments'], ['Open jobs', 'openJobs'], ['Awaiting approval', 'awaitingApproval'], ['In progress', 'inProgress'], ['On hold', 'onHold'], ['Ready for pickup', 'readyForPickup']];

export default function AdvisorReports() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => { setLoading(true); try { setError(''); setData(await staffApi.reportSummary()); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to load workshop reports.'); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);
  return <StaffFrame role="advisor" active="Reports"><main className="min-h-screen bg-slate-100 p-5 text-slate-800 lg:p-10"><div className="flex flex-wrap items-center justify-between gap-3"><div><a href="/advisor/dashboard" className="text-sm font-bold text-blue-600">← Back to dashboard</a><h1 className="mt-6 text-3xl font-bold">Workshop reports</h1><p className="mt-1 text-sm text-slate-500">Live queue and repair performance summary.</p></div><button onClick={load} disabled={loading} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-bold disabled:opacity-60">{loading ? 'Refreshing...' : 'Refresh'}</button></div>{error && <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><button onClick={load} className="font-bold underline">Try again</button></div>}{loading ? <p className="mt-8 text-sm text-slate-500">Loading reports...</p> : <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{metrics.map(([label, key]) => <div className="rounded-2xl bg-white p-5 shadow-sm" key={key}><div className="text-3xl font-bold">{data?.[key] ?? 0}</div><div className="mt-1 text-sm text-slate-500">{label}</div></div>)}</div>}</main></StaffFrame>;
}
