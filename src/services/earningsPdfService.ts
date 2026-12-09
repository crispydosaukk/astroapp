import { NativeModules, Platform } from 'react-native';

export interface EarningsStatementTransaction {
  id: string;
  customer: string;
  type: string;
  date: string;
  amount: string;
}

export interface EarningsStatementPayload {
  astrologerName: string;
  email?: string;
  phone?: string;
  generatedAt: string;
  availableBalance: string;
  totalEarnings: string;
  completedCalls: number;
  nextPayoutDate: string;
  transactions: EarningsStatementTransaction[];
}

const PdfShareNative = NativeModules.PdfShare as
  | { generateAndShareEarningsPdf?: (payloadJson: string) => Promise<string> }
  | undefined;

/**
 * Generates an actual formatted PDF statement and shares the PDF file via native share sheet
 * (Android) or print/PDF export dialog (Web). Never falls back to sharing plain text instead of PDF.
 */
export async function shareEarningsStatementPdf(
  payload: EarningsStatementPayload
): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (!PdfShareNative?.generateAndShareEarningsPdf) {
      throw new Error('Native PDF share module is unavailable in this build.');
    }
    await PdfShareNative.generateAndShareEarningsPdf(JSON.stringify(payload));
    return true;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const rowsHtml = payload.transactions.length
      ? payload.transactions
          .map(
            (t, idx) =>
              `<tr><td>${idx + 1}</td><td>${t.id}</td><td>${t.customer}</td><td>${t.type}</td><td>${t.date}</td><td style="text-align:right;color:#15803d;font-weight:700;">${t.amount}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="6" style="text-align:center;color:#666;">No completed transactions recorded yet.</td></tr>';

    const win = window.open('', '_blank', 'width=860,height=720');
    if (win) {
      win.document.write(`<!DOCTYPE html><html><head><title>AstroParihar Earnings Statement</title>
        <style>body{font-family:system-ui,sans-serif;padding:24px;color:#292522}h1{color:#4A201A;margin-bottom:4px}
        .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:18px 0}
        .card{background:#FAF6EE;border:1px solid #E2D4BA;padding:12px;border-radius:8px}
        table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:8px;border-bottom:1px solid #EAE0D0;text-align:left}
        th{background:#FAF6EE;color:#4A201A}</style></head><body>
        <h1>AstroParihar Earnings & Payout Statement</h1>
        <p>${payload.astrologerName} • Generated ${payload.generatedAt}</p>
        <div class="cards">
          <div class="card"><small>Available Balance</small><div><b>${payload.availableBalance}</b></div></div>
          <div class="card"><small>Total Earnings</small><div><b>${payload.totalEarnings}</b></div></div>
          <div class="card"><small>Completed Calls</small><div><b>${payload.completedCalls}</b></div></div>
          <div class="card"><small>Next Payout</small><div><b>${payload.nextPayoutDate}</b></div></div>
        </div>
        <table><thead><tr><th>#</th><th>Txn ID</th><th>Customer</th><th>Type</th><th>Date</th><th style="text-align:right">Amount</th></tr></thead>
        <tbody>${rowsHtml}</tbody></table></body></html>`);
      win.document.close();
      win.focus();
      win.print();
      return true;
    }
  }

  return false;
}
