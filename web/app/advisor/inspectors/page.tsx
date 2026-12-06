'use client';

import { useEffect, useMemo, useState } from 'react';
import StaffFrame from '@/components/StaffFrame';
import { staffApi } from '@/lib/api';

const PAGE_SIZE_OPTIONS = [8, 15, 25];

export default function InspectorsPage() {
  const [inspectors, setInspectors] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setError('');
      const [people, repairJobs] = await Promise.all([staffApi.inspectors(), staffApi.repairJobs()]);
      setInspectors(people);
      setJobs(repairJobs);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to load inspector data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filteredJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return jobs.filter((job) => {
      const matchesSearch = !term || [job.job_number, job.complaint, job.vehicle?.plate_number, job.vehicle?.make, job.vehicle?.model].some((value) => String(value || '').toLowerCase().includes(term));
      const matchesStatus = status === 'all' || job.status === status;
      return matchesSearch && matchesStatus;
    });
  }, [jobs, search, status]);

  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const visibleJobs = filteredJobs.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  const assign = async (jobId: string, inspectorId: string) => {
    setSavingId(jobId); setMessage(''); setError('');
    try {
      await staffApi.assignInspector(jobId, inspectorId);
      setMessage('Inspector assignment saved.');
      await load();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Assignment failed.');
    } finally {
      setSavingId('');
    }
  };

  return <StaffFrame role="advisor" active="Inspectors">
    <main className="sf-page p-5 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><div className="sf-kicker">W01 / inspector operations</div><h1 className="mt-2 text-3xl font-bold">Vehicle inspectors</h1><p className="mt-1 text-sm text-slate-500">Assign checked-in vehicles and monitor active inspection workload.</p></div>
        <button type="button" onClick={load} disabled={loading} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold">{loading ? 'Refreshing...' : 'Refresh'}</button>
      </div>

      {error && <div className="mt-6 flex items-center justify-between rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><button onClick={() => setError('')} className="font-bold">Dismiss</button></div>}
      {message && <div className="mt-6 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? [1, 2, 3].map((item) => <div key={item} className="sf-card h-28 animate-pulse bg-slate-100" />) : inspectors.length ? inspectors.map((person) => <article key={person.id} className="sf-card p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-slate-800">{person.name}</h2><p className="mt-1 truncate text-xs text-slate-500">{person.email}</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">Active</span></div><p className="mt-5 text-sm text-slate-500"><span className="text-xl font-bold text-slate-800">{person.active_jobs}</span> active jobs</p></article>) : <div className="sf-card p-5 text-sm text-slate-500 sm:col-span-2 xl:col-span-4">No active vehicle inspectors have been created yet.</div>}
      </section>

      <section className="sf-card mt-8 overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 p-5"><div><h2 className="font-bold text-slate-800">Repair-job assignment</h2><p className="mt-1 text-xs text-slate-500">Only checked-in vehicles can be assigned.</p></div><div className="flex flex-wrap gap-2"><input aria-label="Search repair jobs" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search job, vehicle, plate..." className="sf-input w-56 px-3 py-2 text-xs" /><select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sf-input px-3 py-2 text-xs"><option value="all">All statuses</option>{Array.from(new Set(jobs.map((job) => job.status))).map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></div></div>
        {loading ? <div className="p-8 text-sm text-slate-500">Loading repair jobs...</div> : visibleJobs.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Job</th><th className="p-4">Vehicle</th><th className="p-4">Status</th><th className="p-4">Check-in</th><th className="p-4">Inspector</th></tr></thead><tbody>{visibleJobs.map((job) => <tr key={job.id} className="border-t border-slate-100"><td className="p-4 font-bold text-slate-800">{job.job_number}</td><td className="p-4"><div className="font-medium">{job.vehicle?.make} {job.vehicle?.model}</div><div className="text-xs text-slate-500">{job.vehicle?.plate_number}</div></td><td className="p-4"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">{job.status.replaceAll('_', ' ')}</span></td><td className="p-4 text-xs text-slate-500">{job.checked_in_at ? 'Checked in' : 'Pending'}</td><td className="p-4"><select aria-label={`Assign inspector for ${job.job_number}`} disabled={!job.checked_in_at || savingId === job.id || !inspectors.length} value={job.assigned_inspector?.id || ''} onChange={(event) => event.target.value && assign(job.id, event.target.value)} className="sf-input min-w-44 px-3 py-2 text-xs"><option value="">{savingId === job.id ? 'Saving...' : 'Unassigned'}</option>{inspectors.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></td></tr>)}</tbody></table></div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-xs text-slate-500"><span>Showing {filteredJobs.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredJobs.length)} of {filteredJobs.length}</span><div className="flex items-center gap-2"><label>Rows <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="sf-input ml-1 px-2 py-1"><option>{PAGE_SIZE_OPTIONS[0]}</option><option>{PAGE_SIZE_OPTIONS[1]}</option><option>{PAGE_SIZE_OPTIONS[2]}</option></select></label><button disabled={page === 1} onClick={() => setPage((current) => current - 1)} className="rounded border px-3 py-1.5 disabled:opacity-40">Previous</button><span>Page {page} of {pageCount}</span><button disabled={page === pageCount} onClick={() => setPage((current) => current + 1)} className="rounded border px-3 py-1.5 disabled:opacity-40">Next</button></div></div></> : <div className="p-8 text-center text-sm text-slate-500">No repair jobs match the current search and status filter.</div>}
      </section>
    </main>
  </StaffFrame>;
}
