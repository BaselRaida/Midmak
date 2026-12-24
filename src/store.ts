import { useEffect, useState } from 'preact/hooks';
import { position, type Book } from './calc.ts';
import type { Lang } from './i18n.ts';

export interface State extends Book {
  v: 1; lang: Lang; theme: 'auto' | 'light' | 'dark';
  goalPct: number; dayLossPct: number; feePct: number; lastRisk: number;
}
export interface Quote { price: number; change: number; at: number }

const KEY = 'midmak', QUOTES = 'midmak-quotes';
export const fresh = (): State => ({
  v: 1, lang: 'ar', theme: 'auto', flows: [], trades: [], days: {}, goalPct: 5, dayLossPct: 3, feePct: 0.1, lastRisk: 1,
});
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const numOrNull = (x: unknown) => x === null || num(x);
const list = (x: unknown): x is any[] => Array.isArray(x);

/** Accepts only a complete, well-formed book, so a bad file can never replace good data. */
export function parseState(text: string): State | null {
  let s: any;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || typeof s !== 'object' || s.v !== 1) return null;
  const ok = ['ar', 'en'].includes(s.lang) && ['auto', 'light', 'dark'].includes(s.theme)
    && [s.goalPct, s.dayLossPct, s.feePct, s.lastRisk].every(num)
    && list(s.flows) && s.flows.every((f: any) => typeof f?.id === 'string' && num(f.amount) && num(f.at))
    && list(s.trades) && s.trades.every((t: any) => typeof t?.id === 'string' && typeof t.symbol === 'string' && typeof t.note === 'string'
      && num(t.maxRiskPct) && numOrNull(t.target) && numOrNull(t.manualPrice)
      && list(t.fills) && t.fills.length > 0 && t.fills.every((f: any) => typeof f?.id === 'string' && ['buy', 'sell'].includes(f.side)
        && num(f.price) && f.price > 0 && num(f.qty) && f.qty > 0 && num(f.fee) && f.fee >= 0 && num(f.at))
      && list(t.stops) && t.stops.every((x: any) => x && numOrNull(x.price) && num(x.at)))
    && s.days && typeof s.days === 'object' && !Array.isArray(s.days)
    && Object.entries<any>(s.days).every(([k, d]) => /^\d{4}-\d\d-\d\d$/.test(k) && num(d?.limitPct) && num(d.goalPct) && typeof d.note === 'string' && num(d.at));
  return ok ? s : null;
}

export let corrupt = false;
export let saveFailed = false;
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const s = parseState(raw);
    if (s) return s;
    localStorage.setItem(KEY + '-damaged', raw);
    corrupt = true;
  } catch { saveFailed = true; }
  return fresh();
}
function loadQuotes(): Record<string, Quote> {
  try { return JSON.parse(localStorage.getItem(QUOTES) ?? '{}') ?? {}; } catch { return {}; }
}

let state = load();
let quotes = loadQuotes();
export let priceError = false;
const missing = new Set<string>();
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export const getState = () => state;
export function update(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch { saveFailed = true; }
  emit();
}
export function useStore() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump(n => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return { s: state, quotes };
}
addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  const next = parseState(e.newValue);
  if (next) { state = next; emit(); }
});

export const isMissing = (sym: string) => missing.has(sym);
const API = 'https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI&symbols=';

async function request(symbols: string[]): Promise<void> {
  const res = await fetch(API + encodeURIComponent(JSON.stringify(symbols.map(s => s + 'USDT'))), { signal: AbortSignal.timeout(10000) });
  if (res.status === 400) {
    if (symbols.length === 1) { missing.add(symbols[0]); return; }
    await Promise.all(symbols.map(s => request([s])));
    return;
  }
  if (!res.ok) throw new Error(String(res.status));
  const at = Date.now();
  for (const r of await res.json()) {
    const price = Number(r.lastPrice), open = Number(r.openPrice);
    const sym = String(r.symbol).slice(0, -4);
    if (price > 0) { quotes = { ...quotes, [sym]: { price, change: open > 0 ? (price / open - 1) * 100 : 0, at } }; missing.delete(sym); }
  }
}
export async function fetchPrices(symbols: string[]) {
  const want = [...new Set(symbols)].filter(s => s && !missing.has(s));
  if (!want.length) return;
  try {
    await request(want);
    priceError = false;
    try { localStorage.setItem(QUOTES, JSON.stringify(quotes)); } catch { /* quotes are only a cache */ }
  } catch { priceError = true; }
  emit();
}
export function startPolling() {
  const tick = () => {
    if (document.visibilityState === 'visible')
      void fetchPrices(state.trades.filter(t => position(t).open).map(t => t.symbol));
  };
  tick();
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', tick);
}
