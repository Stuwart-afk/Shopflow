export function buildDeliveryReceiptEmail(
  delivered: any,
  recipientName: string,
  registeredCustomerName?: string,
) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const peso = (n: number) =>
    `PHP ${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const revisions: any[] = delivered.estimate?.revisions ?? [];
  const approvedItems = revisions.length
    ? revisions.flatMap((rev: any) =>
        (rev.items ?? [])
          .filter((i: any) => i.decision === 'approved')
          .map((i: any) => ({ ...i, stmt: `#${rev.revision_number}` })),
      )
    : (delivered.estimate?.items ?? [])
        .filter((i: any) => i.decision === 'approved')
        .map((i: any) => ({ ...i, stmt: '#1' }));

  let laborTotal = 0;
  let partsTotal = 0;
  const rowsHtml = approvedItems
    .map((item: any) => {
      const qty = Number(item.quantity || 0);
      const unit = Number(item.unit_price || 0);
      const total = qty * unit;
      if (item.item_type === 'part') partsTotal += total;
      else laborTotal += total;
      return `<tr>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${esc(item.stmt)}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;">${esc(item.item_type === 'part' ? 'Part' : 'Labor')}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;">${esc(item.description)}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${qty}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${esc(peso(unit))}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:700;">${esc(peso(total))}</td>
      </tr>`;
    })
    .join('');

  const grandTotal = laborTotal + partsTotal;
  const vehicleLabel = delivered.vehicle
    ? `${delivered.vehicle.year || ''} ${delivered.vehicle.make} ${delivered.vehicle.model} (${delivered.vehicle.plate_number})`.trim()
    : 'Vehicle';
  const releaseDate = new Date(
    delivered.delivery?.delivered_at || delivered.delivered_at || Date.now(),
  ).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const advisorName = delivered.delivery?.advisor?.name || 'Service Advisor';
  const mechanicName = delivered.assigned_mechanic?.name || 'Assigned Mechanic';
  const customerName =
    registeredCustomerName?.trim() ||
    delivered.appointment?.customer?.user?.name ||
    recipientName ||
    'Customer';

  const textLines = [
    `Hello ${customerName},`,
    '',
    `Your vehicle (${vehicleLabel}) has been released for repair job ${delivered.job_number}.`,
    `Date: ${releaseDate} · Released To: ${recipientName}`,
    `Service Advisor: ${advisorName} · Mechanic: ${mechanicName}`,
    '',
    ...approvedItems.map(
      (i: any) =>
        `- [${i.stmt}] ${i.description} (${i.quantity} x ${peso(Number(i.unit_price || 0))}) = ${peso(Number(i.quantity || 0) * Number(i.unit_price || 0))}`,
    ),
    '',
    `Labor Subtotal: ${peso(laborTotal)}`,
    `Parts Subtotal: ${peso(partsTotal)}`,
    `Total Authorized: ${peso(grandTotal)}`,
    '',
    `Work Performed: ${delivered.work_performed || 'Completed all approved repair items.'}`,
    '',
    'Thank you for trusting ShopFlow Auto Service!',
  ];

  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:680px;margin:0 auto;color:#1e293b;font-size:13px;line-height:1.45;">
    <h2 style="margin:0 0 8px 0;color:#0f172a;">ShopFlow Vehicle Release Slip &amp; Service Receipt</h2>
    <p style="margin:0 0 12px 0;color:#475569;">Job <strong>${esc(delivered.job_number)}</strong> · ${esc(releaseDate)} · Status: <strong>DELIVERED</strong></p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#64748b;color:#fff;font-weight:700;width:160px;">Customer</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">${esc(customerName)}</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#64748b;color:#fff;font-weight:700;">Vehicle</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">${esc(vehicleLabel)}</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#64748b;color:#fff;font-weight:700;">Released To</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">${esc(recipientName)}</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#64748b;color:#fff;font-weight:700;">Advisor / Mechanic</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">${esc(advisorName)} / ${esc(mechanicName)}</td></tr>
    </table>
    ${
      approvedItems.length
        ? `<table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
            <thead>
              <tr style="background:#64748b;color:#fff;">
                <th style="padding:6px 8px;border:1px solid #64748b;">Stmt</th>
                <th style="padding:6px 8px;border:1px solid #64748b;text-align:left;">Type</th>
                <th style="padding:6px 8px;border:1px solid #64748b;text-align:left;">Description</th>
                <th style="padding:6px 8px;border:1px solid #64748b;">Qty</th>
                <th style="padding:6px 8px;border:1px solid #64748b;text-align:right;">Unit Price</th>
                <th style="padding:6px 8px;border:1px solid #64748b;text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>`
        : ''
    }
    <table style="margin-left:auto;border-collapse:collapse;min-width:250px;font-size:12px;margin-bottom:14px;">
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Labor Subtotal</td><td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:right;">${esc(peso(laborTotal))}</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Parts Subtotal</td><td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:right;">${esc(peso(partsTotal))}</td></tr>
      <tr><td style="padding:6px 8px;border:1px solid #94a3b8;background:#eef2ff;font-weight:800;">AUTHORIZED TOTAL</td><td style="padding:6px 8px;border:1px solid #94a3b8;background:#eef2ff;font-weight:800;text-align:right;">${esc(peso(grandTotal))}</td></tr>
    </table>
    <p style="margin:0 0 8px 0;font-size:12px;"><strong>Work Performed:</strong> ${esc(delivered.work_performed || 'Completed all approved repair items.')}</p>
    <p style="margin:12px 0 0 0;color:#475569;font-size:12px;">Thank you for trusting <strong>ShopFlow Auto Service</strong>.</p>
  </div>`;

  return { text: textLines.join('\n'), html };
}
