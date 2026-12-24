import type { ProgressLogDto } from '../../core/services/progress-report.service';

export interface ProgressReportPdfData {
  logs: ProgressLogDto[];
  goal: { startWeight: number; targetWeight: number } | null;
  goalProgressPct: number | null;
  currentWeight: number | null;
  currentBodyFat: number | null;
  currentMuscleMass: number | null;
}

/** Builds the print-styled HTML document for the progress-report PDF export. */
export function buildProgressReportHtml(data: ProgressReportPdfData): string {
  const { logs, goal, goalProgressPct: prog } = data;
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const fmt = (d: string) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

  const rows = [...logs].reverse().map((e, i) => `
      <tr>
        <td class="idx">${i + 1}</td>
        <td>${fmt(e.loggedAt)}</td>
        <td><strong>${e.weight}</strong> kg</td>
        <td>${e.bodyFat != null ? e.bodyFat + ' %' : '—'}</td>
        <td>${e.muscleMass != null ? e.muscleMass + ' kg' : '—'}</td>
      </tr>`).join('');

  const stat = (label: string, val: string) =>
    `<div class="stat"><span class="stat-val">${val}</span><span class="stat-lbl">${label}</span></div>`;

  const summary = `
    <section class="stats">
      ${stat('Current Weight', (data.currentWeight ?? '—') + ' kg')}
      ${stat('Body Fat', data.currentBodyFat != null ? data.currentBodyFat + ' %' : '—')}
      ${stat('Muscle Mass', data.currentMuscleMass != null ? data.currentMuscleMass + ' kg' : '—')}
      ${stat('Entries', String(logs.length))}
    </section>`;

  const goalBlock = goal ? `
    <h2>Weight Goal</h2>
    <section class="goal">
      <div class="goal-grid">
        <div><span>Start</span><strong>${goal.startWeight} kg</strong></div>
        <div><span>Current</span><strong>${data.currentWeight ?? '—'} kg</strong></div>
        <div><span>Target</span><strong class="lime">${goal.targetWeight} kg</strong></div>
        ${prog != null ? `<div><span>Progress</span><strong class="lime">${prog}%</strong></div>` : ''}
      </div>
      ${prog != null ? `<div class="bar"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, prog))}%"></div></div>` : ''}
    </section>` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>arena-progress-${new Date().toISOString().slice(0, 10)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;background:#eceae4;color:#181818;padding:32px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sheet{max-width:820px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.12)}
  header{background:linear-gradient(135deg,#181818,#10131B);color:#fff;padding:30px 36px;position:relative;overflow:hidden}
  header::after{content:'';position:absolute;top:0;right:0;bottom:0;width:6px;background:#C6EF2E}
  .brand{display:flex;align-items:center;gap:12px}
  .logo{width:38px;height:38px;border-radius:10px;background:#C6EF2E;color:#10131B;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px}
  .brand h1{font-size:22px;font-weight:800;letter-spacing:-.02em}
  .brand span{color:#C6EF2E}
  .sub{margin-top:14px;font-size:13px;color:rgba(255,255,255,.6)}
  .sub strong{color:#fff}
  .body{padding:26px 36px 34px}
  h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#6b6b6b;margin:24px 0 12px;font-weight:700}
  .body h2:first-child{margin-top:0}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
  .stat{background:#f6f6f4;border:1px solid rgba(0,0,0,.05);border-radius:14px;padding:16px;text-align:center}
  .stat-val{display:block;font-size:23px;font-weight:800;letter-spacing:-.02em;color:#181818}
  .stat-lbl{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:#8a8a8a;margin-top:4px;font-weight:600}
  .goal{background:linear-gradient(135deg,rgba(198,239,46,.14),rgba(198,239,46,.04));border:1px solid rgba(198,239,46,.3);border-radius:16px;padding:18px 20px}
  .goal-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
  .goal-grid div{display:flex;flex-direction:column;gap:2px}
  .goal-grid span{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#8a8a8a;font-weight:600}
  .goal-grid strong{font-size:17px;font-weight:800}
  .lime{color:#4d7c0f}
  .bar{height:7px;border-radius:7px;background:rgba(0,0,0,.06);margin-top:16px;overflow:hidden}
  .bar-fill{height:100%;border-radius:7px;background:linear-gradient(90deg,#aed81f,#C6EF2E)}
  table{width:100%;border-collapse:collapse;margin-top:6px;font-size:13px}
  thead th{text-align:left;padding:10px 12px;background:#10131B;color:#fff;font-size:10px;text-transform:uppercase;letter-spacing:.06em}
  tbody td{padding:10px 12px;border-bottom:1px solid rgba(0,0,0,.05)}
  tbody tr:nth-child(even){background:#faf9f6}
  td.idx{color:#b0b0b0;font-weight:700;width:36px}
  footer{padding:18px 36px;border-top:1px solid rgba(0,0,0,.06);color:#9a9a9a;font-size:11px;text-align:center}
  @media print{body{background:#fff;padding:0}.sheet{box-shadow:none;border-radius:0}}
</style>
</head>
<body>
  <div class="sheet">
    <header>
      <div class="brand"><div class="logo">A</div><h1>ARENA <span>· Progress Report</span></h1></div>
      <div class="sub">Generated on <strong>${today}</strong> · ${logs.length} measurement${logs.length === 1 ? '' : 's'}</div>
    </header>
    <div class="body">
      <h2>Summary</h2>
      ${summary}
      ${goalBlock}
      <h2>Measurement Timeline</h2>
      <table>
        <thead><tr><th>#</th><th>Date</th><th>Weight</th><th>Body Fat</th><th>Muscle Mass</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <footer>Arena Fitness · Keep showing up — your progress is your power.</footer>
  </div>
</body>
</html>`;
}

/**
 * Renders print-styled HTML into a hidden iframe and opens the browser's
 * print dialog - "Save as PDF" downloads a PDF without a PDF library.
 */
export function printHtmlDocument(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) { iframe.remove(); return; }

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow!;
  const cleanup = () => iframe.remove();

  const triggerPrint = () => {
    win.focus();
    // Remove the iframe once the print dialog is dismissed.
    win.onafterprint = () => setTimeout(cleanup, 0);
    win.print();
    // Fallback cleanup in case onafterprint never fires.
    setTimeout(cleanup, 60000);
  };

  // Give the document (and fonts) a moment to lay out before printing.
  if (doc.readyState === 'complete') {
    setTimeout(triggerPrint, 250);
  } else {
    win.onload = () => setTimeout(triggerPrint, 250);
  }
}
