'use client';

import { useEffect, useState } from 'react';
import { staffApi } from '@/lib/api';

const metrics = [['Appointments', 'appointments'], ['Open jobs', 'openJobs'], ['Awaiting approval', 'awaitingApproval'], ['In progress', 'inProgress'], ['On hold', 'onHold'], ['Ready for pickup', 'readyForPickup'], ['Completed jobs', 'completedJobs']];

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [data, setData] = useState<any>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = async () => { setLoading(true); try { setError(''); setData(await staffApi.reportSummary()); } catch (e: any) { setError(e?.response?.data?.message || 'Unable to load reports.'); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const exportReport = () => downloadCsv(`shopflow-report-${new Date().toISOString().slice(0, 10)}.csv`, [['Metric', 'Value'], ...metrics.map(([label, key]) => [label, String(data?.[key] ?? 0)])]);
  return <main className="min-h-screen bg-slate-100 p-5 text-slate-800 lg:p-10"><div className="flex flex-wrap items-center justify-between gap-3"><div><a href="/admin/dashboard" className="text-sm font-bold text-blue-600">← Back to dashboard</a><h1 className="mt-6 text-3xl font-bold">Reports</h1><p className="mt-1 text-sm text-slate-500">Live operational summary from the shared database.</p></div><button disabled={!data} onClick={exportReport} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Export CSV</button></div>{error && <p className="mt-5 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}{loading ? <p className="mt-8 text-sm text-slate-500">Loading report data...</p> : <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{metrics.map(([label, key]) => <div className="rounded-2xl bg-white p-5 shadow-sm" key={key}><div className="text-3xl font-bold">{data?.[key] ?? 0}</div><div className="mt-1 text-sm text-slate-500">{label}</div></div>)}</div>}</main>;
}
