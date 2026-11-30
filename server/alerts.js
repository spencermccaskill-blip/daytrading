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

/**
 * macOS alert. Banners are silenced by Do Not Disturb and Focus, so by default it also plays the sound directly
 * and opens an alert box that stays up (10 minutes) until it is closed: neither is a notification, so both get
 * through. Text goes in as arguments, never into the script, so nothing in it can run.
 */
export function macNotify(title, body, { popup = true } = {}) {
  if (process.platform !== 'darwin') return;
  const run = (lines, ...args) => execFile('osascript', [...lines.flatMap(l => ['-e', l]), ...args], () => {});
  // The banner carries the sound only when the alert box is off (otherwise the sound is played directly, below).
  run(['on run argv', `display notification (item 2 of argv) with title "The Desk" subtitle (item 1 of argv)${popup ? '' : ' sound name "Glass"'}`, 'end run'], title, body);
  if (!popup) return;
  execFile('afplay', ['/System/Library/Sounds/Glass.aiff'], () => {});
  run(['on run argv', 'display alert ("The Desk: " & (item 1 of argv)) message (item 2 of argv) giving up after 600', 'end run'], title, body);
}
