"use client";

import { useMemo, useState } from "react";
import type { RepairJob } from "@/lib/types";
import { allEstimateItems } from "@/lib/workflow";
import { printReleaseSlip } from "@/lib/printReleaseSlip";

type DeliveryPayload = {
  recipient_type: "registered_customer" | "authorized_representative";
  recipient_name: string;
  recipient_relationship?: string;
  identity_verification_method: "government_id_sighted" | "customer_account_match" | "pickup_authorization" | "other";
  advisor_confirmed_identity: boolean;
};

type Props = {
  job: RepairJob;
  isSaving: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (payload: DeliveryPayload) => void | Promise<void>;
};

const money = (value: number) => `₱${value.toLocaleString()}`;

export default function VehicleDeliveryDialog({ job, isSaving, error, onClose, onSubmit }: Props) {
  const registeredName = job.appointment?.customer?.user?.name || "";
  const [recipientType, setRecipientType] = useState<DeliveryPayload["recipient_type"]>("registered_customer");
  const [recipientName, setRecipientName] = useState(registeredName);
  const [relationship, setRelationship] = useState("");
  const [verificationMethod, setVerificationMethod] = useState<DeliveryPayload["identity_verification_method"]>("government_id_sighted");
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const approvedItems = useMemo(
    () =>
      allEstimateItems(job).filter(
        (item) => item.decision === "approved",
      ),
    [job],
  );
  const handlePrint = () => {
    printReleaseSlip(job, {
      recipientType,
      recipientName,
      recipientRelationship: relationship,
      verificationMethod,
    });
  };
  const breakdown = useMemo(
    () =>
      approvedItems.reduce(
        (result: { labor: number; parts: number }, item) => {
          const amount = Number(item.quantity || 0) * Number(item.unit_price || 0);
          if (item.item_type === "labor") result.labor += amount;
          else result.parts += amount;
          return result;
        },
        { labor: 0, parts: 0 },
      ),
    [approvedItems],
  );
  const inspection = job.quality_inspections?.[0];
  const workNotes =
    job.notes?.filter((note) => note.visibility === "customer") || [];
  const ready = Boolean(recipientName.trim()) && (recipientType !== "authorized_representative" || Boolean(relationship.trim())) && identityConfirmed;

  const submit = () => {
    if (!ready) return;
    void onSubmit({
      recipient_type: recipientType,
      recipient_name: recipientName.trim(),
      ...(recipientType === "authorized_representative" ? { recipient_relationship: relationship.trim() } : {}),
      identity_verification_method: verificationMethod,
      advisor_confirmed_identity: identityConfirmed,
    });
  };

  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4" role="dialog" aria-modal="true" aria-labelledby="delivery-title">
    <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl lg:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="sf-kicker">Vehicle release</div>
          <h2 id="delivery-title" className="mt-2 text-2xl font-bold">Review and record delivery</h2>
          <p className="mt-1 text-sm text-slate-500">{job.job_number} · {job.vehicle?.make} {job.vehicle?.model} · {job.appointment?.customer?.user?.name || "Customer"}</p>
        </div>
        <div className="sf-no-print flex items-center gap-2">
          <button type="button" onClick={handlePrint} disabled={isSaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-50">Print release slip</button>
          <button type="button" onClick={onClose} disabled={isSaving} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50">Close</button>
        </div>
      </div>

      <section className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-emerald-950">Final inspection</h3><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase text-emerald-800">{inspection?.outcome || "No recorded result"}</span></div>
        {inspection && <p className="mt-1 text-xs text-emerald-900">Attempt {inspection.attempt_number} · {inspection.inspector?.name || "Assigned inspector"} · {inspection.submitted_at ? new Date(inspection.submitted_at).toLocaleString() : "Not submitted"}</p>}
        {inspection?.checklist_items?.length ? <div className="mt-3 grid gap-2 md:grid-cols-2">{inspection.checklist_items.map((check) => <div key={check.id} className="rounded-lg bg-white p-3 text-xs"><b>{check.label}</b><span className="ml-2 text-emerald-800">{check.result || "No result"}</span>{check.notes && <p className="mt-1 text-slate-600">{check.notes}</p>}</div>)}</div> : <p className="mt-2 text-sm text-emerald-900">No checklist details are available.</p>}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="font-bold">Completed work</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{job.work_performed || "No completion summary recorded."}</p>
          {workNotes.length > 0 && <div className="mt-3 space-y-2">{workNotes.map((note) => <p key={note.id} className="rounded-lg bg-blue-50 p-2 text-xs text-blue-900">Customer-visible note: {note.note}</p>)}</div>}
        </section>
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="font-bold">Parts and labor recorded</h3>
          <div className="mt-2">
            <p className="text-xs font-bold uppercase text-slate-500">Parts</p>
            {job.parts_used?.length ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{job.parts_used.map((part) => <li key={part.id}>{part.quantity} × {part.part_name}{part.part_number ? ` (${part.part_number})` : ""}</li>)}</ul> : <p className="mt-1 text-xs text-slate-500">No parts entries.</p>}
          </div>
          <div className="mt-3">
            <p className="text-xs font-bold uppercase text-slate-500">Labor</p>
            {job.labor_entries?.length ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{job.labor_entries.map((labor) => <li key={labor.id}>{labor.description} · {labor.minutes_worked} min</li>)}</ul> : <p className="mt-1 text-xs text-slate-500">No labor entries.</p>}
          </div>
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
        <h3 className="font-bold text-blue-950">Approved repair-cost summary</h3>
        <p className="mt-1 text-xs text-blue-900">Based on approved items in the current estimate revision. This is a repair-cost summary, not an invoice or payment-status record.</p>
        <div className="mt-3 space-y-1">{approvedItems.length ? approvedItems.map((item) => <div key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.description} · {item.item_type} · qty {item.quantity}</span><b>{money(Number(item.quantity || 0) * Number(item.unit_price || 0))}</b></div>) : <p className="text-sm text-slate-600">No approved estimate items in the current revision.</p>}</div>
        <div className="mt-3 grid gap-2 border-t border-blue-200 pt-3 text-sm sm:grid-cols-3"><div>Labor <b className="ml-1">{money(breakdown.labor)}</b></div><div>Parts <b className="ml-1">{money(breakdown.parts)}</b></div><div>Total <b className="ml-1">{money(breakdown.labor + breakdown.parts)}</b></div></div>
      </section>

      <section className="mt-5 rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold">Pickup recipient and verification</h3>
        <p className="mt-1 text-xs text-slate-500">Record only the method used and the advisor’s attestation. Do not enter or upload ID numbers, photos, or sensitive document details.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">Recipient type<select value={recipientType} onChange={(event) => setRecipientType(event.target.value as DeliveryPayload["recipient_type"])} className="sf-input mt-2 w-full p-3 text-sm"><option value="registered_customer">Registered customer</option><option value="authorized_representative">Authorized representative</option></select></label>
          <label className="text-xs font-bold text-slate-600">Recipient full name<input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} maxLength={200} className="sf-input mt-2 w-full p-3 text-sm" placeholder="Name of person receiving vehicle" /></label>
          {recipientType === "authorized_representative" && <label className="text-xs font-bold text-slate-600">Relationship to customer<input value={relationship} onChange={(event) => setRelationship(event.target.value)} maxLength={120} className="sf-input mt-2 w-full p-3 text-sm" placeholder="e.g. spouse, colleague" /></label>}
          <label className="text-xs font-bold text-slate-600">Verification method<select value={verificationMethod} onChange={(event) => setVerificationMethod(event.target.value as DeliveryPayload["identity_verification_method"])} className="sf-input mt-2 w-full p-3 text-sm"><option value="government_id_sighted">Government ID sighted (no details stored)</option><option value="customer_account_match">Customer account details matched</option><option value="pickup_authorization">Pickup authorization confirmed</option><option value="other">Other non-sensitive method</option></select></label>
        </div>
        <label className="mt-4 flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><input type="checkbox" checked={identityConfirmed} onChange={(event) => setIdentityConfirmed(event.target.checked)} className="mt-1" /><span>I, the responsible advisor, attest that I performed the selected verification and confirmed the recipient is authorized. This is an advisor-recorded attestation, not automated identity verification.</span></label>
      </section>
      {error && <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <div className="sf-no-print mt-6 flex flex-wrap justify-end gap-2"><button type="button" onClick={handlePrint} disabled={isSaving} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:border-blue-400">Print release slip</button><button type="button" onClick={onClose} disabled={isSaving} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold">Cancel</button><button type="button" disabled={!ready || isSaving || inspection?.outcome !== "passed"} onClick={submit} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? "Recording…" : "Confirm and record delivery"}</button></div>
    </div>
  </div>;
}
