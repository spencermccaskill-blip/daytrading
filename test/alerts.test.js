// Alerts: one notification per tradable suggestion, never for one that is blocked, late or already taken.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newAlerts } from '../server/alerts.js';
import { buildState } from '../server/desk.js';
import { demoInput } from '../server/demo.js';
import { defaultSettings } from '../server/guard.js';
import { createApp } from '../server/index.js';

test('a fresh signal that fits your risk alerts once, with entry, stop, target and size', () => {
  const s = buildState(demoInput('long')), seen = new Set();
  const first = newAlerts(s, seen);
  assert.equal(first.length, 1);
  assert.match(first[0].title, /^LONG MNQ: NY sweep \+ shift$/);
  assert.match(first[0].body, /Entry [\d,.]+ · stop [\d,.]+ · target [\d,.]+ · \d+ MNQ, \$\d+ risk\. Prices are about/);
  seen.add(first[0].key);
  assert.equal(newAlerts(s, seen).length, 0);
});

test('no alert for a late entry, a stop too wide, a lockout, an armed setup or a finished trade', () => {
  for (const name of ['late', 'locked', 'armed', 'won', 'lost', 'watching', 'closed', 'stale']) assert.equal(newAlerts(buildState(demoInput(name)), new Set()).length, 0, name);
  const tight = defaultSettings(); tight.personal.riskPerTrade = 50;
  assert.equal(newAlerts(buildState({ ...demoInput('long'), settings: tight }), new Set()).length, 0);
});

test('a resting pullback order that fits alerts; already in the journal does not', () => {
  const card = { setup: { name: 'TJR sweep + break + pullback', research: true }, pending: [{ kind: 'limit', side: 'SHORT', trigger: 27267.5, stop: 27300, target: 27200, contracts: 1, riskDollars: 65, check: { verdict: 'PASS' }, signalId: 'tjr2_nyopen:2026-11-30', taken: false }] };
  const st = { feed: { delayed: false }, answer: { kind: 'signal', ...card, others: [] } };
  const a = newAlerts(st, new Set());
  assert.equal(a.length, 1);
  assert.match(a[0].title, /SHORT MNQ, resting order: TJR sweep \+ break \+ pullback \*/);
  assert.match(a[0].body, /Sell limit 27,267.50/);
  card.pending[0].taken = true;
  assert.equal(newAlerts({ ...st, answer: { kind: 'signal', ...card, others: [] } }, new Set()).length, 0);
});

test('the server alerts from its own loop, can be switched off, and sends a test from Settings', async () => {
  const inp = demoInput('long'), dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-'));
  fs.writeFileSync(path.join(dataDir, 'bars.json'), JSON.stringify(inp.store.toJSON()));
  const sent = [];
  const { app, checkAlerts, settings } = createApp({ dataDir, clock: () => inp.now, fetchImpl: async () => { throw new Error('offline'); }, notify: (t, b, o) => sent.push([t, b, o]) });
  // The demo bars are on a chart feed; mark it as just posted so the desk treats prices as current.
  const server = await new Promise(r => { const x = app.listen(0, () => r(x)); });
  const base = `http://localhost:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    await post('/api/bars', { symbol: 'CME_MINI:MNQ1!', resolution: '5', bars: [] });
    const fired = checkAlerts();
    assert.ok(fired.length >= 1, 'alerted');
    assert.equal(checkAlerts().length, 0, 'only once');
    await post('/api/settings', { alerts: { on: false } });
    assert.equal(settings.alerts.on, false);
    await post('/api/settings', { alerts: { test: true } });
    assert.equal(sent.at(-1)[0], 'Test');
    assert.deepEqual(sent[0][2], { popup: true });                 // the alert box and sound are on by default
    await post('/api/settings', { alerts: { popup: false, test: true } });
    assert.deepEqual(sent.at(-1)[2], { popup: false });
  } finally { server.close(); }
});
