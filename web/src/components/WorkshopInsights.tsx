import type { Appointment, RepairJob } from "@/lib/types";

function rate(count: number, total: number) {
  return total ? Math.round(100 * count / total) + "%" : "No data";
}

export default function WorkshopInsights({ jobs, appointments, from, to, service }: {
  jobs: RepairJob[];
  appointments: Appointment[];
  from: string;
  to: string;
  service: string;
}) {
  const inspected = jobs.filter(job => job.quality_inspections?.some(q => q.status === "submitted"));
  const rework = inspected.filter(job => job.quality_inspections?.some(
    q => q.status === "submitted" && q.outcome === "failed",
  )).length;
  const resolved = appointments.filter(a =>
    ["completed", "no_show"].includes(a.status) &&
    (!from || Date.parse(a.start_at) >= Date.parse(from + "T00:00:00+08:00")) &&
    (!to || Date.parse(a.start_at) <= Date.parse(to + "T23:59:59.999+08:00")) &&
    (service === "all" || a.service_id === service || a.services?.some(s => s.service_id === service))
  );
  const missed = resolved.filter(a => a.status === "no_show").length;
  const load = new Map<string, { name: string; count: number }>();
  for (const job of jobs) {
    if (["cancelled", "delivered", "ready_for_pickup"].includes(job.status)) continue;
    const id = job.assigned_mechanic_id || "none";
    const name = job.assigned_mechanic?.name || "Unassigned";
    load.set(id, { name, count: (load.get(id)?.count ?? 0) + 1 });
  }
  return (
    <section className="sf-card mt-5 grid gap-6 p-6 text-sm md:grid-cols-3">
      <div>
        <h2 className="font-bold">Rework rate</h2>
        <p className="my-2 text-2xl font-bold">{rate(rework, inspected.length)}</p>
        <p className="text-xs text-slate-500">{rework} of {inspected.length} inspected jobs failed at least one quality check.</p>
      </div>
      <div>
        <h2 className="font-bold">No-show rate</h2>
        <p className="my-2 text-2xl font-bold">{rate(missed, resolved.length)}</p>
        <p className="text-xs text-slate-500">{missed} missed out of {resolved.length} completed or missed visits. Uses scheduled date and service only, in Manila time.</p>
      </div>
      <div>
        <h2 className="font-bold">Active jobs by mechanic</h2>
        {!load.size && <p className="mt-2 text-xs text-slate-500">No active work in this selection.</p>}
        {[...load].sort((a,b) => b[1].count - a[1].count).map(([id,{name,count}]) => (
          <div className="mt-2 flex justify-between gap-3 border-b border-slate-100 pb-1" key={id}>
            <span>{name}</span><strong>{count}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
