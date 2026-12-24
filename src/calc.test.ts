import test from 'node:test';
import assert from 'node:assert/strict';
import { position, dayReport, totals, suggestQty, riskAt, stones, streaks, dayStart, shiftDay, type Trade, type Book, type Fill } from './calc.ts';

const D = '2026-03-10';
const at = (h: number, key = D) => dayStart(key) + h * 3600e3;
let n = 0;
const fill = (side: 'buy' | 'sell', price: number, qty: number, h: number, fee = 0, key = D): Fill =>
  ({ id: String(n++), side, price, qty, fee, at: at(h, key) });
const trade = (fills: Fill[], stop: number | null = 90, o: Partial<Trade> = {}): Trade => ({
  id: 't' + n++, symbol: 'SOL', fills, stops: stop === null ? [] : [{ price: stop, at: fills[0].at }],
  target: null, maxRiskPct: 2, note: '', manualPrice: null, ...o,
});
const book = (trades: Trade[], cap = 1000): Book => ({ flows: [{ id: 'f', amount: cap, at: at(0, '2026-03-01') }], trades, days: {} });
const rules = (b: Book, limit = 3) => dayReport(b, D, limit, 0).violations.map(v => v.rule);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('average entry, partial sale and fees', () => {
  const p = position(trade([fill('buy', 100, 1, 1, 1), fill('buy', 200, 1, 2, 1), fill('sell', 200, 1, 3, 2)]));
  near(p.avg, 151); near(p.realized, 47); near(p.qty, 1); near(p.bought, 302);
});
test('full close clears float dust', () => {
  const p = position(trade([fill('buy', 1, 0.1, 1), fill('buy', 1, 0.2, 2), fill('sell', 2, 0.3, 3)]));
  assert.equal(p.open, false); assert.equal(p.cost, 0); near(p.realized, 0.3); assert.equal(p.oversold, false);
});
test('selling more than held, or before buying, is flagged', () => {
  assert.ok(position(trade([fill('buy', 1, 1, 1), fill('sell', 1, 2, 2)])).oversold);
  assert.ok(position(trade([fill('buy', 1, 1, 5), fill('sell', 1, 1, 2)])).oversold);
});
test('cash and settled capital', () => {
  const t = totals(book([trade([fill('buy', 100, 2, 1), fill('sell', 110, 1, 2)])]));
  near(t.realized, 10); near(t.openCost, 100); near(t.cash, 910); near(t.settled, 1010);
});
test('suggested size risks exactly the chosen share', () => {
  const o = { equity: 1000, cash: 1000, entry: 100, stop: 95, riskPct: 1, feePct: 0.1 };
  const q = suggestQty(o);
  near(riskAt(q, q * 100 * 1.001, 95, 0.1), 10);
  near(suggestQty({ ...o, cash: 50 }), 50 / 100.1);
  assert.equal(suggestQty({ ...o, stop: 101 }), 0);
});
test('a disciplined day has no violations', () => {
  assert.deepEqual(rules(book([trade([fill('buy', 100, 2, 1), fill('sell', 90, 2, 2)])])), []);
  assert.deepEqual(rules(book([])), []);
});
test('each rule is caught', () => {
  assert.deepEqual(rules(book([trade([fill('buy', 100, 1, 1)], null)])), ['stop']);
  assert.deepEqual(rules(book([trade([fill('buy', 100, 5, 1)])])), ['risk']);
  assert.deepEqual(rules(book([trade([fill('buy', 100, 1, 1)], 90, { stops: [{ price: 90, at: at(1) }, { price: 80, at: at(2) }] })])), ['keepStop']);
  assert.deepEqual(rules(book([trade([fill('buy', 100, 2, 1), fill('sell', 85, 2, 2)])])), ['honorStop']);
  const loser = trade([fill('buy', 100, 3, 1), fill('sell', 90, 3, 2)], 90, { maxRiskPct: 3 });
  assert.deepEqual(rules(book([loser, trade([fill('buy', 100, 1, 3)])])), ['limit']);
  assert.deepEqual(rules(book([loser, trade([fill('buy', 100, 1, 1.5)])])), []);
});
test('raising a stop is fine', () => {
  assert.deepEqual(rules(book([trade([fill('buy', 100, 1, 1)], 90, { stops: [{ price: 90, at: at(1) }, { price: 100, at: at(2) }] })])), []);
});
test('streak counts consecutive kept days', () => {
  const b = book([trade([fill('buy', 100, 1, 1, 0, '2026-03-08')], null)]);
  for (const k of ['2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', D])
    b.days[k] = { limitPct: 3, goalPct: 5, note: '', at: 0 };
  const s = stones(b, 0);
  assert.deepEqual(s.map(x => x.ok), [true, true, true, false, true, true]);
  assert.deepEqual(streaks(s, D), { current: 2, best: 3 });
  assert.equal(streaks(s, shiftDay(D, 1)).current, 2);
  assert.equal(streaks(s, shiftDay(D, 2)).current, 0);
});
