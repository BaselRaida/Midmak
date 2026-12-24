export type Side = 'buy' | 'sell';
export interface Fill { id: string; side: Side; price: number; qty: number; fee: number; at: number }
export interface Stop { price: number | null; at: number }
export interface Trade {
  id: string; symbol: string; fills: Fill[]; stops: Stop[];
  target: number | null; maxRiskPct: number; note: string; manualPrice: number | null;
}
export interface Flow { id: string; amount: number; at: number }
export interface DayClose { limitPct: number; goalPct: number; note: string; at: number }
export interface Book { flows: Flow[]; trades: Trade[]; days: Record<string, DayClose> }

export type RuleId = 'stop' | 'risk' | 'keepStop' | 'honorStop' | 'limit';
export const RULES: RuleId[] = ['stop', 'risk', 'keepStop', 'honorStop', 'limit'];
export interface Violation { rule: RuleId; tradeId: string }

/** How far under the stop a sale may land before it counts as ignoring the stop. */
const SLIPPAGE = 0.01;
/** Rounding room when comparing the planned risk with the real one. */
const RISK_TOLERANCE = 1.05;

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const dayStart = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};
export const shiftDay = (key: string, n: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n).getTime());
};

export interface Step { fill: Fill; trade: Trade; realized: number; qty: number; cost: number }
export interface Position {
  qty: number; cost: number; avg: number; bought: number; realized: number;
  open: boolean; oversold: boolean; steps: Step[]; openedAt: number; lastAt: number;
}

/** Weighted-average cost, fees included on both sides. */
export function position(trade: Trade): Position {
  const fills = [...trade.fills].sort((a, b) => a.at - b.at);
  let qty = 0, cost = 0, bought = 0, realized = 0, peak = 0, oversold = false;
  const steps: Step[] = [];
  for (const f of fills) {
    let gain = 0;
    if (f.side === 'buy') {
      qty += f.qty;
      cost += f.price * f.qty + f.fee;
      bought += f.price * f.qty + f.fee;
      peak = Math.max(peak, qty);
    } else {
      if (f.qty > qty + peak * 1e-9) oversold = true;
      const part = qty > 0 ? Math.min(1, f.qty / qty) : 0;
      gain = f.price * f.qty - f.fee - cost * part;
      cost -= cost * part;
      qty -= f.qty;
      realized += gain;
    }
    if (qty <= peak * 1e-9) { qty = 0; cost = 0; }
    steps.push({ fill: f, trade, realized: gain, qty, cost });
  }
  return {
    qty, cost, avg: qty > 0 ? cost / qty : 0, bought, realized, open: qty > 0, oversold, steps,
    openedAt: fills[0]?.at ?? 0, lastAt: fills.at(-1)?.at ?? 0,
  };
}

export const currentStop = (t: Trade) => t.stops.at(-1)?.price ?? null;

function stopAt(t: Trade, time: number): number | null {
  const past = t.stops.filter(s => s.at <= time);
  return (past.length ? past.at(-1)! : t.stops[0])?.price ?? null;
}

/** What is lost, in USDT, if the whole position sells at the stop. */
export const riskAt = (qty: number, cost: number, stop: number, feePct: number) =>
  cost - qty * stop * (1 - feePct / 100);

const steps = (b: Book) =>
  b.trades.flatMap(t => position(t).steps).sort((x, y) => x.fill.at - y.fill.at);

export interface Totals { deposited: number; realized: number; openCost: number; cash: number; settled: number }
export function totals(b: Book): Totals {
  const deposited = b.flows.reduce((s, f) => s + f.amount, 0);
  let realized = 0, openCost = 0;
  for (const t of b.trades) { const p = position(t); realized += p.realized; openCost += p.cost; }
  const settled = deposited + realized;
  return { deposited, realized, openCost, cash: settled - openCost, settled };
}

export interface DayReport {
  key: string; startEquity: number; realized: number; pct: number;
  buys: number; sells: number; violations: Violation[]; limitHit: boolean;
}
export function dayReport(b: Book, key: string, limitPct: number, feePct: number): DayReport {
  const from = dayStart(key), to = dayStart(shiftDay(key, 1));
  const all = steps(b);
  const inDay = (t: number) => t >= from && t < to;
  const startEquity = b.flows.filter(f => f.at < to).reduce((s, f) => s + f.amount, 0)
    + all.filter(s => s.fill.at < from).reduce((s, x) => s + x.realized, 0);
  const violations: Violation[] = [];
  const flag = (rule: RuleId, tradeId: string) => {
    if (!violations.some(v => v.rule === rule && v.tradeId === tradeId)) violations.push({ rule, tradeId });
  };
  const limit = startEquity * limitPct / 100;
  let realized = 0, buys = 0, sells = 0, limitHit = false;

  for (const s of all) {
    const { fill, trade } = s;
    if (!inDay(fill.at)) continue;
    const stop = stopAt(trade, fill.at);
    if (fill.side === 'buy') {
      buys++;
      if (limitHit) flag('limit', trade.id);
      const first = trade.stops[0];
      if (!first || first.price === null || first.at >= to) flag('stop', trade.id);
      else if (stop !== null) {
        const allowed = (startEquity + realized) * trade.maxRiskPct / 100;
        if (riskAt(s.qty, s.cost, stop, feePct) > allowed * RISK_TOLERANCE) flag('risk', trade.id);
      }
    } else {
      sells++;
      realized += s.realized;
      if (stop !== null && fill.price < stop * (1 - SLIPPAGE)) flag('honorStop', trade.id);
      if (limit > 0 && realized <= -limit) limitHit = true;
    }
  }
  for (const t of b.trades)
    t.stops.forEach((s, i) => {
      const prev = i ? t.stops[i - 1].price : null;
      if (inDay(s.at) && prev !== null && (s.price === null || s.price < prev)) flag('keepStop', t.id);
    });
  return {
    key, startEquity, realized, pct: startEquity > 0 ? realized / startEquity * 100 : 0,
    buys, sells, violations, limitHit,
  };
}

export interface Stone { key: string; ok: boolean; goal: boolean; report: DayReport }
export const stones = (b: Book, feePct: number): Stone[] =>
  Object.keys(b.days).sort().map(key => {
    const d = b.days[key];
    const report = dayReport(b, key, d.limitPct, feePct);
    return { key, ok: report.violations.length === 0, goal: report.pct >= d.goalPct, report };
  });

/** Today still being open does not break the streak; a skipped or broken day does. */
export function streaks(list: Stone[], today: string): { current: number; best: number } {
  let best = 0, run = 0, prev = '';
  for (const s of list) {
    run = s.ok ? (prev && shiftDay(prev, 1) === s.key ? run + 1 : 1) : 0;
    best = Math.max(best, run);
    prev = s.key;
  }
  const alive = prev === today || (prev !== '' && shiftDay(prev, 1) === today);
  return { current: alive ? run : 0, best };
}

/** Quantity whose loss at the stop equals the chosen share of capital, capped by cash. */
export function suggestQty(o: { equity: number; cash: number; entry: number; stop: number; riskPct: number; feePct: number }): number {
  const f = o.feePct / 100;
  const perUnit = o.entry * (1 + f) - o.stop * (1 - f);
  if (!(o.entry > 0) || !(o.stop > 0) || o.stop >= o.entry || !(o.riskPct > 0) || o.equity <= 0) return 0;
  return Math.max(0, Math.min(o.equity * o.riskPct / 100 / perUnit, o.cash / (o.entry * (1 + f))));
}

export function stats(b: Book) {
  const closed = b.trades.map(position).filter(p => !p.open && p.steps.length > 0);
  const wins = closed.filter(p => p.realized > 0), losses = closed.filter(p => p.realized <= 0);
  const avg = (l: Position[]) => l.length ? l.reduce((s, p) => s + p.realized, 0) / l.length : 0;
  return {
    closed: closed.length, winRate: closed.length ? wins.length / closed.length * 100 : 0,
    avgWin: avg(wins), avgLoss: avg(losses), expectancy: avg(closed),
  };
}
