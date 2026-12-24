import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { getState, type Quote } from './store.ts';
import { translate, type Key } from './i18n.ts';
import type { Trade } from './calc.ts';

export const t = (k: Key, v?: Record<string, string | number>) => translate(getState().lang, k, v);

/** Reads Arabic or Latin digits. Empty is null; anything malformed is NaN. */
export function parseNum(text: string): number | null {
  const s = text.trim()
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, '.').replace(/[٬,\s]/g, '');
  if (!s) return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : NaN;
}
const nf = (min: number, max: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
const two = nf(2, 2);
export const money = (n: number) => (n < -0.005 ? '−' : '') + '$' + two.format(Math.abs(n));
export const signed = (n: number) => (n > 0.005 ? '+' : n < -0.005 ? '−' : '') + '$' + two.format(Math.abs(n));
export const pct = (n: number, d = 2) => nf(0, d).format(Math.abs(n)) + '%';
export const signedPct = (n: number) => (n > 0.005 ? '+' : n < -0.005 ? '−' : '') + two.format(Math.abs(n)) + '%';
export const priceFmt = (n: number) => n >= 100 ? two.format(n) : new Intl.NumberFormat('en-US', { maximumSignificantDigits: n >= 1 ? 6 : 5 }).format(n);
export const qtyFmt = (n: number) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 }).format(n);
export const plain = (n: number, sig = 10) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: sig, useGrouping: false }).format(n);
export const floorTo = (n: number, d: number) => Math.floor(n * 10 ** d + 1e-7) / 10 ** d;
export const dateFmt = (ms: number, time = true) =>
  new Intl.DateTimeFormat(getState().lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-GB',
    { day: 'numeric', month: 'short', ...(time ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'long' }) }).format(ms);

export const N = ({ children, tone }: { children: ComponentChildren; tone?: number }) =>
  <bdi dir="ltr" class={'num' + (tone === undefined ? '' : tone > 0.005 ? ' up' : tone < -0.005 ? ' down' : '')}>{children}</bdi>;

export const priceOf = (tr: Trade, q: Record<string, Quote>): number | null =>
  tr.manualPrice ?? q[tr.symbol]?.price ?? null;

const PATHS = {
  wall: 'M3 19h8v-5H3zM13 19h8v-5h-8zM3 12h4V7H3zM9 12h12V7H9z',
  list: 'M4 7h16M4 12h16M4 17h10', plus: 'M12 5v14M5 12h14', gear: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5',
  book: 'M5 4h13v16H7a2 2 0 0 1-2-2zM9 9h5M9 13h5', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', back: 'M9 5l7 7-7 7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
export const Icon = ({ name, size = 24 }: { name: keyof typeof PATHS; size?: number }) =>
  <svg class={'icon i-' + name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export const Logo = ({ size = 32 }: { size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true"><g fill="#F4E7B0"><rect x="4" y="52" width="30" height="14" /><rect x="38" y="52" width="30" height="14" /><rect x="4" y="34" width="14" height="14" /><rect x="22" y="34" width="46" height="14" /><rect x="4" y="16" width="30" height="14" /></g><rect x="38" y="8" width="30" height="14" fill="#E3A72F" /></svg>;

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} class="sheet" aria-label={title}
    onCancel={e => { e.preventDefault(); onClose(); }}
    onMouseDown={e => { if (e.target === ref.current) onClose(); }}>
    <div class="sheet-in">
      <header class="sheet-head"><h2>{title}</h2><button class="icon-btn" type="button" onClick={onClose} aria-label={t('close')}><Icon name="x" /></button></header>
      {children}
    </div>
  </dialog>;
}

export function Confirm({ text, action, onYes, onClose }: { text: string; action: string; onYes: () => void; onClose: () => void }) {
  return <Sheet title={action} onClose={onClose}><p>{text}</p>
    <div class="actions"><button class="btn danger" onClick={() => { onYes(); onClose(); }}>{action}</button><button class="btn quiet" onClick={onClose}>{t('cancel')}</button></div></Sheet>;
}

export function Field(p: { label: string; value: string; onInput: (v: string) => void; error?: string; text?: boolean; hint?: string; list?: string; type?: 'datetime-local' }) {
  const id = 'f-' + p.label.replace(/\W+/g, '') + [...p.label].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return <div class="field"><label for={id}>{p.label}</label>
    <input id={id} value={p.value} list={p.list} type={p.type ?? 'text'} inputMode={p.text || p.type ? undefined : 'decimal'} dir={p.text ? 'auto' : 'ltr'} class={p.text ? '' : 'num'}
      autocomplete="off" placeholder={p.hint} aria-invalid={!!p.error} aria-describedby={p.error ? id + 'e' : undefined}
      onInput={e => p.onInput(e.currentTarget.value)} />
    {p.error && <p class="err" id={id + 'e'}>{p.error}</p>}</div>;
}

export const localInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
