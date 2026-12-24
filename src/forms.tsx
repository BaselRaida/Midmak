import { useEffect, useState } from 'preact/hooks';
import { currentStop, dayKey, dayReport, position, riskAt, RULES, suggestQty, totals, type Fill, type Trade } from './calc.ts';
import { cleanSymbol, coinName, SYMBOLS } from './coins.ts';
import { fetchPrices, getState, isMissing, uid, update, useStore } from './store.ts';
import { Field, Icon, N, Sheet, floorTo, localInput, money, parseNum, plain, priceFmt, qtyFmt, t } from './lib.tsx';

const bad = (n: number | null) => n === null || !(n > 0);
const todayReport = () => { const s = getState(); return dayReport(s, dayKey(Date.now()), s.dayLossPct, s.feePct); };

function useWhen() {
  const [when, setWhen] = useState('');
  const at = () => when ? new Date(when).getTime() : Date.now();
  return { at, field: (error?: string) => <Field label={t('when')} type="datetime-local" value={when || localInput(Date.now())} onInput={setWhen} error={error} /> };
}
const badTime = (at: number) => Number.isNaN(at) || at > Date.now() + 60000;

/** New trade, or another buy on an open one. */
export function BuyForm({ trade, onClose }: { trade?: Trade; onClose: () => void }) {
  const { s, quotes } = useStore();
  const [symText, setSym] = useState(trade?.symbol ?? '');
  const [entry, setEntry] = useState('');
  const [entryTouched, touch] = useState(false);
  const [stopText, setStop] = useState('');
  const [targetText, setTarget] = useState('');
  const [riskText, setRisk] = useState(plain(s.lastRisk));
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const when = useWhen();
  const sym = cleanSymbol(symText), live = quotes[sym];

  useEffect(() => {
    if (!sym) return;
    const id = setTimeout(() => void fetchPrices([sym]), 400);
    return () => clearTimeout(id);
  }, [sym]);
  useEffect(() => { if (!entryTouched) setEntry(live && !isMissing(sym) ? plain(live.price) : ''); }, [live?.price, sym]);

  const tot = totals(s), held = trade ? position(trade) : null;
  const price = parseNum(entry), amt = parseNum(amount), risk = trade ? trade.maxRiskPct : parseNum(riskText);
  const stop = trade ? currentStop(trade) : parseNum(stopText), target = trade ? trade.target : parseNum(targetText);
  const f = s.feePct / 100;
  const heldRisk = held && stop ? Math.max(0, riskAt(held.qty, held.cost, stop, s.feePct)) : 0;
  const room = risk ? tot.settled * risk / 100 - heldRisk : 0;
  const fit = price && stop && room > 0
    ? floorTo(suggestQty({ equity: tot.settled, cash: tot.cash, entry: price, stop, riskPct: room / tot.settled * 100, feePct: s.feePct }) * price * (1 + f), 2) : 0;
  const qty = price && amt ? amt / (price * (1 + f)) : 0;
  const loss = qty && stop ? riskAt((held?.qty ?? 0) + qty, (held?.cost ?? 0) + amt!, stop, s.feePct) : null;
  const gain = qty && target ? ((held?.qty ?? 0) + qty) * target * (1 - f) - (held?.cost ?? 0) - amt! : null;
  const over = loss !== null && risk !== null && loss > tot.settled * risk / 100 * 1.05;
  const limitHit = todayReport().limitHit;
  const at = when.at();

  const errs = {
    sym: !sym ? t('e_coin') : '', price: bad(price) ? t('e_pos') : '',
    stop: trade || stop === null ? '' : bad(stop) ? t('e_num') : price && stop >= price ? t('e_stop') : '',
    target: trade || target === null ? '' : bad(target) ? t('e_num') : price && target <= price ? t('e_target') : '',
    risk: trade ? '' : bad(risk) || risk! > 100 ? t('e_range', { a: 0.1, b: 100 }) : '',
    amount: bad(amt) ? t('e_pos') : amt! > tot.cash + 0.005 ? t('e_cash', { c: money(Math.max(0, tot.cash)) }) : '',
    when: badTime(at) ? t('e_future') : '',
  };
  const e = (k: keyof typeof errs) => tried ? errs[k] : '';

  const submit = (ev: Event) => {
    ev.preventDefault();
    setTried(true);
    if (Object.values(errs).some(Boolean)) return;
    const fill: Fill = { id: uid(), side: 'buy', price: price!, qty, fee: qty * price! * f, at };
    if (trade) update(x => ({ trades: x.trades.map(y => y.id === trade.id ? { ...y, fills: [...y.fills, fill] } : y) }));
    else update(x => ({
      lastRisk: risk!, trades: [...x.trades, {
        id: uid(), symbol: sym, fills: [fill], stops: stop ? [{ price: stop, at }] : [], target, maxRiskPct: risk!, note: note.trim(),
        manualPrice: isMissing(sym) ? price : null,
      }],
    }));
    onClose();
  };

  return <Sheet title={trade ? `${t('buyMore')} ${trade.symbol}` : t('newTrade')} onClose={onClose}>
    <form onSubmit={submit} noValidate>
      {limitHit && <p class="notice bad">{t('limitHit', { l: s.dayLossPct + '%' })}</p>}
      {!trade && <><Field text label={t('coin')} hint={t('coinHint')} list="coins" value={symText} onInput={v => { setSym(v); touch(false); }} error={e('sym')} />
        <datalist id="coins">{SYMBOLS.map(c => <option key={c} value={c}>{coinName(c, s.lang)}</option>)}</datalist></>}
      {sym && isMissing(sym) && <p class="notice">{t('manual')}</p>}
      <div class="two">
        <Field label={t('entry')} value={entry} onInput={v => { touch(true); setEntry(v); }} error={e('price')} />
        {!trade && <Field label={t('stop')} value={stopText} onInput={setStop} error={e('stop')} />}
        {!trade && <Field label={t('targetOpt')} value={targetText} onInput={setTarget} error={e('target')} />}
        {!trade && <Field label={t('riskPct')} value={riskText} onInput={setRisk} error={e('risk')} />}
      </div>
      {fit > 0 && <div class="suggest"><span>{t('suggest', { a: '' })}<N>{money(fit)}</N></span><button type="button" class="btn small" onClick={() => setAmount(plain(fit))}>{t('use')}</button></div>}
      <Field label={t('amount')} value={amount} onInput={setAmount} error={e('amount')} />
      <dl class="facts">
        <div><dt>{t('cash')}</dt><dd><N>{money(tot.cash)}</N></dd></div>
        {qty > 0 && <div><dt>{t('youBuy')}</dt><dd><N>{qtyFmt(qty)}</N></dd></div>}
        {loss !== null && <div><dt>{t('lossAtStop')}</dt><dd><N>{money(Math.max(0, loss))}</N></dd></div>}
        {gain !== null && <div><dt>{t('gainAtTarget')}</dt><dd><N>{money(gain)}</N></dd></div>}
        {gain !== null && loss !== null && loss > 0 && gain > 0 && <div><dt>{t('ratio')}</dt><dd><N>{(gain / loss).toFixed(1)} : 1</N></dd></div>}
      </dl>
      {!stop && <p class="notice">{t('noStopWarn')}</p>}
      {over && <p class="notice bad">{t('overRisk')}</p>}
      {when.field(e('when'))}
      {!trade && <Field text label={t('note')} value={note} onInput={setNote} />}
      <button class="btn main">{limitHit ? t('logAnyway') : t('logBuy')}</button>
    </form>
  </Sheet>;
}

export function SellForm({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const { s, quotes } = useStore();
  const p = position(trade);
  const live = trade.manualPrice ?? quotes[trade.symbol]?.price;
  const [priceText, setPrice] = useState(live ? plain(live) : '');
  const [qtyText, setQty] = useState(plain(p.qty, 15));
  const [all, setAll] = useState(true);
  const [tried, setTried] = useState(false);
  const when = useWhen();
  const price = parseNum(priceText), qty = all ? p.qty : parseNum(qtyText), at = when.at(), stop = currentStop(trade);
  const fill: Fill = { id: uid(), side: 'sell', price: price ?? 0, qty: qty ?? 0, fee: (price ?? 0) * (qty ?? 0) * s.feePct / 100, at };
  const next = position({ ...trade, fills: [...trade.fills, fill] });
  const ok = !bad(price) && !bad(qty);
  const errs = { price: bad(price) ? t('e_pos') : '', qty: bad(qty) ? t('e_pos') : next.oversold ? t('e_held') : '', when: badTime(at) ? t('e_future') : '' };
  const submit = (ev: Event) => {
    ev.preventDefault(); setTried(true);
    if (Object.values(errs).some(Boolean)) return;
    update(x => ({ trades: x.trades.map(y => y.id === trade.id ? { ...y, fills: [...y.fills, fill] } : y) }));
    onClose();
  };
  return <Sheet title={`${t('sell')} ${trade.symbol}`} onClose={onClose}><form onSubmit={submit} noValidate>
    <Field label={t('price')} value={priceText} onInput={setPrice} error={tried ? errs.price : ''} />
    <Field label={t('qty')} value={qtyText} onInput={v => { setAll(false); setQty(v); }} error={tried ? errs.qty : ''} />
    <div class="chips">{[25, 50, 75, 100].map(x => <button type="button" key={x} class="btn small" onClick={() => { setAll(x === 100); setQty(plain(p.qty * x / 100, 15)); }}><N>{x}%</N></button>)}</div>
    {ok && !next.oversold && <dl class="facts"><div><dt>{t('realized')}</dt><dd><N tone={next.realized - p.realized}>{money(next.realized - p.realized)}</N></dd></div><div><dt>{t('fee')}</dt><dd><N>{money(fill.fee)}</N></dd></div></dl>}
    {ok && stop !== null && price! < stop * 0.99 && <p class="notice bad">{t('belowStopWarn')}</p>}
    {when.field(tried ? errs.when : '')}
    <button class="btn main">{t('logSell')}</button>
  </form></Sheet>;
}

export function StopForm({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const cur = currentStop(trade);
  const [text, setText] = useState(cur ? plain(cur) : '');
  const [tried, setTried] = useState(false);
  const v = parseNum(text);
  const err = v !== null && bad(v) ? t('e_num') : v === null && cur === null ? t('e_pos') : '';
  const lowered = cur !== null && !err && (v === null || v < cur);
  const submit = (ev: Event) => {
    ev.preventDefault(); setTried(true);
    if (err) return;
    if (v !== cur) update(x => ({ trades: x.trades.map(y => y.id === trade.id ? { ...y, stops: [...y.stops, { price: v, at: Date.now() }] } : y) }));
    onClose();
  };
  return <Sheet title={t('moveStop')} onClose={onClose}><form onSubmit={submit} noValidate>
    <Field label={t('stop')} value={text} onInput={setText} error={tried ? err : ''} />
    <dl class="facts"><div><dt>{t('avgEntry')}</dt><dd><N>{priceFmt(position(trade).avg)}</N></dd></div></dl>
    {lowered && <p class="notice bad">{t('lowerWarn')}</p>}
    <button class="btn main">{t('save')}</button></form></Sheet>;
}

export function EditForm({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const [target, setTarget] = useState(trade.target ? plain(trade.target) : '');
  const [manual, setManual] = useState(trade.manualPrice ? plain(trade.manualPrice) : '');
  const [note, setNote] = useState(trade.note);
  const showManual = trade.manualPrice !== null || isMissing(trade.symbol);
  const a = parseNum(target), b = parseNum(manual);
  const e1 = a !== null && bad(a) ? t('e_num') : '', e2 = b !== null && bad(b) ? t('e_num') : '';
  const submit = (ev: Event) => {
    ev.preventDefault();
    if (e1 || e2) return;
    update(x => ({ trades: x.trades.map(y => y.id === trade.id ? { ...y, target: a, manualPrice: showManual ? b : y.manualPrice, note: note.trim() } : y) }));
    onClose();
  };
  return <Sheet title={t('editTrade')} onClose={onClose}><form onSubmit={submit} noValidate>
    <Field label={t('targetOpt')} value={target} onInput={setTarget} error={e1} />
    {showManual && <Field label={t('manualPrice')} value={manual} onInput={setManual} error={e2} />}
    <Field text label={t('note')} value={note} onInput={setNote} />
    <button class="btn main">{t('save')}</button></form></Sheet>;
}

export function RuleList({ report }: { report: ReturnType<typeof dayReport> }) {
  const trades = getState().trades;
  return <ul class="rules">{RULES.map(r => {
    const hit = report.violations.filter(v => v.rule === r);
    return <li key={r} class={hit.length ? 'broken' : ''}><Icon name={hit.length ? 'x' : 'check'} size={20} /><span>{t(`r_${r}`)}
      {hit.length > 0 && <small> <bdi dir="ltr">{hit.map(v => trades.find(x => x.id === v.tradeId)?.symbol).join(', ')}</bdi></small>}</span>
      <span class="sr">{hit.length ? t('broken') : t('kept')}</span></li>;
  })}</ul>;
}

export function CloseDay({ day, onDone, onClose }: { day: string; onDone: (k: string) => void; onClose: () => void }) {
  const { s } = useStore();
  const [note, setNote] = useState('');
  const r = dayReport(s, day, s.dayLossPct, s.feePct);
  const quiet = r.buys + r.sells === 0 && r.violations.length === 0;
  const submit = (ev: Event) => {
    ev.preventDefault();
    update(x => ({ days: { ...x.days, [day]: { limitPct: x.dayLossPct, goalPct: x.goalPct, note: note.trim(), at: Date.now() } } }));
    onDone(day);
  };
  return <Sheet title={day === dayKey(Date.now()) ? t('closeDay') : t('closeYesterday')} onClose={onClose}><form onSubmit={submit}>
    {quiet ? <p class="notice good">{t('noTradesDay')}</p> : <>
      <RuleList report={r} />
      <p class={'notice ' + (r.violations.length ? 'bad' : 'good')}>{t(r.violations.length ? 'dayBad' : 'dayOk')}</p></>}
    <Field text label={t('dayNote')} value={note} onInput={setNote} />
    <button class="btn main">{t(day === dayKey(Date.now()) ? 'closeDay' : 'closeYesterday')}</button></form></Sheet>;
}

export function FlowForm({ out, onClose }: { out: boolean; onClose: () => void }) {
  const { s } = useStore();
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const v = parseNum(text), cash = totals(s).cash;
  const err = bad(v) ? t('e_pos') : out && v! > cash + 0.005 ? t('e_withdraw') : '';
  const submit = (ev: Event) => {
    ev.preventDefault(); setTried(true);
    if (err) return;
    update(x => ({ flows: [...x.flows, { id: uid(), amount: out ? -v! : v!, at: Date.now() }] }));
    onClose();
  };
  return <Sheet title={t(out ? 'withdraw' : 'deposit')} onClose={onClose}><form onSubmit={submit} noValidate>
    <Field label={t('amountU')} value={text} onInput={setText} error={tried ? err : ''} />
    <dl class="facts"><div><dt>{t('cash')}</dt><dd><N>{money(cash)}</N></dd></div></dl>
    <button class="btn main">{t(out ? 'withdraw' : 'deposit')}</button></form></Sheet>;
}
