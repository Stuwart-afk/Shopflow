import type { RepairJob } from "@/lib/types";

type ReleaseOverrides = {
  recipientType?: string;
  recipientName?: string;
  recipientRelationship?: string;
  verificationMethod?: string;
};

const VERIFICATION_LABELS: Record<string, string> = {
  government_id_sighted: "Government ID sighted",
  customer_account_match: "Customer account match",
  pickup_authorization: "Pickup authorization",
  other: "Other verified method",
};

const RECIPIENT_LABELS: Record<string, string> = {
  registered_customer: "Registered customer",
  authorized_representative: "Authorized representative",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatPeso(value: number): string {
  return `₱${value.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function printReleaseSlip(
  job: RepairJob,
  overrides?: ReleaseOverrides,
): void {
  const revisions = job.estimate?.revisions || [];
  const approvedRows: Array<{
    stmt: string;
    type: string;
    description: string;
    qty: number;
    unitPrice: number;
    total: number;
  }> = [];

  if (revisions.length > 0) {
    for (const rev of revisions) {
      for (const item of rev.items || []) {
        if (item.decision !== "approved") continue;
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || 0);
        approvedRows.push({
          stmt: `#${rev.revision_number}`,
          type: item.item_type === "part" ? "Part" : "Labor",
          description: item.description,
          qty,
          unitPrice,
          total: qty * unitPrice,
        });
      }
    }
  } else {
    for (const item of job.estimate?.items || []) {
      if (item.decision !== "approved") continue;
      const qty = Number(item.quantity || 0);
      const unitPrice = Number(item.unit_price || 0);
      approvedRows.push({
        stmt: "#1",
        type: item.item_type === "part" ? "Part" : "Labor",
        description: item.description,
        qty,
        unitPrice,
        total: qty * unitPrice,
      });
    }
  }

  const laborTotal = approvedRows
    .filter((row) => row.type === "Labor")
    .reduce((sum, row) => sum + row.total, 0);
  const partsTotal = approvedRows
    .filter((row) => row.type === "Part")
    .reduce((sum, row) => sum + row.total, 0);
  const grandTotal = laborTotal + partsTotal;

  const customerUser = job.appointment?.customer?.user;
  const customerPhone = job.appointment?.customer?.phone;
  const customerName = customerUser?.name || "Walk-in / Registered Customer";
  const customerEmail = customerUser?.email || "";
  const vehicleLabel = job.vehicle
    ? `${job.vehicle.year || ""} ${job.vehicle.make} ${job.vehicle.model}`.trim()
    : "Vehicle";
  const plateLabel = job.vehicle?.plate_number || "—";

  const inspection = job.quality_inspections?.[0];
  const qcLabel = inspection
    ? `${String(inspection.outcome || "passed").toUpperCase()} · ${inspection.inspector?.name || "Inspector"}`
    : "Passed";

  const delivery = job.delivery;
  const recipientName =
    overrides?.recipientName?.trim() || delivery?.recipient_name || customerName;
  const recipientTypeRaw =
    overrides?.recipientType || delivery?.recipient_type || "registered_customer";
  const recipientRel =
    overrides?.recipientRelationship?.trim() ||
    delivery?.recipient_relationship ||
    "";
  const recipientDisplay = recipientRel
    ? `${recipientName} (${RECIPIENT_LABELS[recipientTypeRaw] || recipientTypeRaw} · ${recipientRel})`
    : `${recipientName} (${RECIPIENT_LABELS[recipientTypeRaw] || recipientTypeRaw})`;

  const verificationRaw =
    overrides?.verificationMethod ||
    delivery?.identity_verification_method ||
    "government_id_sighted";
  const verificationDisplay =
    VERIFICATION_LABELS[verificationRaw] || verificationRaw;

  const advisorName =
    delivery?.advisor?.name || "ShopFlow Service Advisor";
  const mechanicName =
    job.assigned_mechanic?.name || "Assigned Mechanic";

  const releaseDate = new Date(
    delivery?.delivered_at || job.delivered_at || Date.now(),
  ).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const statusDisplay =
    job.status === "delivered" ? "DELIVERED" : "QC PASSED · READY";

  const customerNotes = (job.notes || [])
    .filter((n) => n.visibility === "customer")
    .map((n) => n.note)
    .join(" · ");

  const minTableRows = Math.max(approvedRows.length, 5);
  const tableRowsHtml = Array.from({ length: minTableRows }, (_, idx) => {
    const row = approvedRows[idx];
    if (!row) {
      return `<tr>
        <td class="center muted">&nbsp;</td>
        <td></td>
        <td></td>
        <td class="center"></td>
        <td class="right"></td>
        <td class="right muted">0.00</td>
      </tr>`;
    }
    return `<tr>
      <td class="center">${escapeHtml(row.stmt)}</td>
      <td>${escapeHtml(row.type)}</td>
      <td>${escapeHtml(row.description)}</td>
      <td class="center">${row.qty}</td>
      <td class="right">${row.unitPrice.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      <td class="right bold">${row.total.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
    </tr>`;
  }).join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Release Slip - ${escapeHtml(job.job_number)}</title>
<style>
  @page { size: auto; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #1e293b;
    margin: 0;
    padding: 0;
    font-size: 12px;
    line-height: 1.45;
  }
  .page { max-width: 780px; margin: 0 auto; }
  .top-title {
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.03em;
    color: #334155;
    margin: 0 0 12px 0;
  }
  .row { display: flex; justify-content: space-between; gap: 20px; align-items: flex-start; }
  .shop-block h2 { margin: 0; font-size: 15px; color: #0f172a; }
  .shop-block p { margin: 2px 0; color: #475569; font-size: 11.5px; }
  .meta-table { border-collapse: collapse; min-width: 260px; }
  .meta-table td { border: 1px solid #cbd5e1; padding: 5px 9px; font-size: 11px; }
  .meta-label { background: #64748b; color: #fff; font-weight: 700; width: 115px; text-transform: uppercase; letter-spacing: 0.04em; }
  .meta-val { background: #fff; font-weight: 600; text-align: right; color: #0f172a; }
  .grid-2 { display: flex; gap: 20px; margin-top: 16px; }
  .grid-2 > div { flex: 1; }
  .info-table { width: 100%; border-collapse: collapse; }
  .info-table td { border: 1px solid #cbd5e1; padding: 5px 8px; font-size: 11px; }
  .info-label { background: #64748b; color: #fff; font-weight: 700; width: 42%; text-transform: uppercase; font-size: 10px; letter-spacing: 0.03em; }
  .client-bar { background: #94a3b8; color: #fff; font-weight: 700; padding: 5px 9px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  .client-body { padding: 8px 4px; font-size: 11.5px; }
  .client-body p { margin: 2px 0; }
  .items-table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  .items-table th { background: #64748b; color: #fff; padding: 6px 8px; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.04em; border: 1px solid #64748b; text-align: left; }
  .items-table td { border: 1px solid #cbd5e1; padding: 5px 8px; font-size: 11.5px; }
  .center { text-align: center !important; }
  .right { text-align: right !important; }
  .bold { font-weight: 700; color: #0f172a; }
  .muted { color: #94a3b8; }
  .bottom-summary { display: flex; justify-content: space-between; gap: 20px; margin-top: 10px; align-items: flex-start; }
  .remarks { flex: 1.2; font-size: 11px; color: #334155; }
  .remarks-title { font-weight: 700; color: #0f172a; margin-bottom: 4px; }
  .thanks { margin-top: 14px; font-style: italic; color: #475569; text-align: center; }
  .thanks strong { display: block; font-style: normal; font-size: 14px; color: #334155; margin-top: 4px; letter-spacing: 0.06em; }
  .totals-table { border-collapse: collapse; min-width: 260px; }
  .totals-table td { border: 1px solid #cbd5e1; padding: 5px 9px; font-size: 11.5px; }
  .totals-label { background: #f8fafc; font-weight: 700; color: #334155; text-transform: uppercase; font-size: 10.5px; }
  .totals-grand td { background: #eef2ff; font-weight: 800; font-size: 13px; color: #0f172a; border-color: #94a3b8; }
  .signatures { display: flex; justify-content: space-between; gap: 40px; margin-top: 26px; }
  .sig-box { flex: 1; text-align: center; }
  .sig-line { border-top: 1px solid #64748b; padding-top: 5px; font-size: 11px; color: #475569; }
  .perforation { border-top: 1.5px dashed #94a3b8; margin: 22px 0 14px 0; }
  .stub-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
  .stub-title { font-size: 15px; font-weight: 700; color: #64748b; letter-spacing: 0.05em; }
  .stub-footer { display: flex; justify-content: space-between; margin-top: 12px; font-size: 10.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 6px; }
</style>
</head>
<body>
  <div class="page">
    <h1 class="top-title">VEHICLE RELEASE SLIP &amp; SERVICE RECEIPT</h1>

    <div class="row">
      <div class="shop-block">
        <h2>ShopFlow Auto Service</h2>
        <p>Authorized Automotive Workshop</p>
        <p>Workshop Service &amp; Quality Control Center</p>
        <p>support@shopflow.local</p>
      </div>
      <table class="meta-table">
        <tr><td class="meta-label">Date</td><td class="meta-val">${escapeHtml(releaseDate)}</td></tr>
        <tr><td class="meta-label">Receipt / Job No.</td><td class="meta-val">${escapeHtml(job.job_number)}</td></tr>
        <tr><td class="meta-label">Status</td><td class="meta-val">${escapeHtml(statusDisplay)}</td></tr>
      </table>
    </div>

    <div class="grid-2">
      <div>
        <table class="info-table">
          <tr><td class="info-label">Service Advisor</td><td>${escapeHtml(advisorName)}</td></tr>
          <tr><td class="info-label">Assigned Mechanic</td><td>${escapeHtml(mechanicName)}</td></tr>
          <tr><td class="info-label">Final QC</td><td>${escapeHtml(qcLabel)}</td></tr>
          <tr><td class="info-label">Released To</td><td>${escapeHtml(recipientDisplay)}</td></tr>
          <tr><td class="info-label">ID Verification</td><td>${escapeHtml(verificationDisplay)}</td></tr>
        </table>
      </div>
      <div>
        <div class="client-bar">Customer &amp; Vehicle</div>
        <div class="client-body">
          <p><strong>${escapeHtml(customerName)}</strong></p>
          ${customerEmail ? `<p>${escapeHtml(customerEmail)}</p>` : ""}
          ${customerPhone ? `<p>${escapeHtml(customerPhone)}</p>` : ""}
          <p style="margin-top:6px;"><strong>Vehicle:</strong> ${escapeHtml(vehicleLabel)}</p>
          <p><strong>Plate No.:</strong> ${escapeHtml(plateLabel)}</p>
        </div>
      </div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th class="center" style="width:52px;">Stmt</th>
          <th style="width:65px;">Type</th>
          <th>Description</th>
          <th class="center" style="width:52px;">Qty</th>
          <th class="right" style="width:95px;">Unit Price</th>
          <th class="right" style="width:105px;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${tableRowsHtml}
      </tbody>
    </table>

    <div class="bottom-summary">
      <div class="remarks">
        <div class="remarks-title">Work Performed / Remarks:</div>
        <div>${escapeHtml(job.work_performed || "Completed all customer-approved repair items.")}</div>
        ${customerNotes ? `<div style="margin-top:6px;"><strong>Notes:</strong> ${escapeHtml(customerNotes)}</div>` : ""}
        <div class="thanks">
          Authorized repair summary verified upon vehicle release.
          <strong>THANK YOU</strong>
        </div>
      </div>
      <table class="totals-table">
        <tr><td class="totals-label">Labor Subtotal</td><td class="right">${escapeHtml(formatPeso(laborTotal))}</td></tr>
        <tr><td class="totals-label">Parts Subtotal</td><td class="right">${escapeHtml(formatPeso(partsTotal))}</td></tr>
        <tr class="totals-grand"><td>AUTHORIZED TOTAL</td><td class="right">${escapeHtml(formatPeso(grandTotal))}</td></tr>
      </table>
    </div>

    <div class="signatures">
      <div class="sig-box"><div class="sig-line">Released By (${escapeHtml(advisorName)})</div></div>
      <div class="sig-box"><div class="sig-line">Received By (${escapeHtml(recipientName)})</div></div>
    </div>

    <div class="perforation"></div>

    <div class="stub-header">
      <div class="client-bar" style="min-width:220px;">Customer Copy</div>
      <div class="stub-title">RELEASE RECEIPT</div>
    </div>
    <div class="row">
      <div class="client-body" style="padding:2px 0;">
        <p><strong>Customer:</strong> ${escapeHtml(customerName)}</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(vehicleLabel)} · <strong>Plate:</strong> ${escapeHtml(plateLabel)}</p>
        <p><strong>Released To:</strong> ${escapeHtml(recipientName)}</p>
      </div>
      <table class="meta-table">
        <tr><td class="meta-label">Date</td><td class="meta-val">${escapeHtml(releaseDate)}</td></tr>
        <tr><td class="meta-label">Job No.</td><td class="meta-val">${escapeHtml(job.job_number)}</td></tr>
        <tr><td class="meta-label">Total</td><td class="meta-val">${escapeHtml(formatPeso(grandTotal))}</td></tr>
      </table>
    </div>

    <div class="stub-footer">
      <span>ShopFlow Auto Service</span>
      <span>Job: ${escapeHtml(job.job_number)}</span>
      <span>support@shopflow.local</span>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    }
  }, 100);
}
