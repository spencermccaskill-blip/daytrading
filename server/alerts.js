// Alerts: a Mac notification, with a sound, the moment The Desk suggests a trade you can take.
// "Can take" = a live signal on its entry bar (or a resting pullback order to place) from a setup that is
// suggested in the open window, that passes the guard (not locked out, the stop fits your risk). Each one alerts once.
// It never places an order.
import { execFile } from 'node:child_process';

const px = (x) => Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (x) => '$' + Math.round(x).toLocaleString('en-US');

/** Trades in a page state worth an alert that have not alerted yet. Each: { key, title, body }. */
export function newAlerts(state, seen) {
  const a = state?.answer;
  if (!a || a.kind !== 'signal') return [];
  const out = [], delay = state.feed?.delayed ? ` Prices are about ${state.feed.delayMin >= 3 ? state.feed.delayMin : 10} min delayed.` : '';
  const name = (c) => c.setup.name + (c.setup.research ? ' *' : '');
  for (const c of [a, ...(a.others || [])]) {
    if (c.live && c.fresh && c.check?.verdict === 'PASS' && !c.taken) {
      const key = `${c.signalId}|${c.side}`;
      if (!seen.has(key)) out.push({ key, title: `${c.side} MNQ: ${name(c)}`, body: `Entry ${px(c.entry)} · stop ${px(c.stop)} · target ${c.target != null ? px(c.target) : 'none'} · ${c.contracts} MNQ, ${usd(c.riskDollars)} risk.${delay}` });
    }
    for (const p of c.pending || []) {
      if (p.kind !== 'limit' || p.check?.verdict !== 'PASS' || p.taken) continue;
      const key = `${p.signalId}|${p.side}|${p.trigger}`;
      if (!seen.has(key)) out.push({ key, title: `${p.side} MNQ, resting order: ${name(c)}`, body: `${p.side === 'LONG' ? 'Buy' : 'Sell'} limit ${px(p.trigger)} · stop ${px(p.stop)} · target ${px(p.target)} · ${p.contracts} MNQ, ${usd(p.riskDollars)} risk. No trade if price does not come back to it.${delay}` });
    }
  }
  return out;
}

/** macOS notification with a sound. Text goes in as arguments, never into the script, so nothing in it can run. */
export function macNotify(title, body) {
  if (process.platform !== 'darwin') return;
  execFile('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title "The Desk" subtitle (item 1 of argv) sound name "Glass"', '-e', 'end run', title, body], () => {});
}
