import { useEffect, useMemo, useState } from 'preact/hooks';
import { currentStop, dayKey, dayReport, position, shiftDay, stats, stones, streaks, totals, type Trade } from './calc.ts';
import { coinName } from './coins.ts';
import { corrupt, fresh, isMissing, parseState, priceError, saveFailed, update, useStore, type State } from './store.ts';
import { Confirm, Field, Icon, Logo, N, dateFmt, money, parseNum, pct, plain, priceFmt, priceOf, qtyFmt, signed, signedPct, t } from './lib.tsx';
import { BuyForm, CloseDay, EditForm, FlowForm, RuleList, SellForm, StopForm } from './forms.tsx';
import { fontName, installFont, removeFont } from './font.ts';
import { Install } from './Install.tsx';
import { Wall } from './Wall.tsx';

type Tab = 'home' | 'trades' | 'record' | 'settings';
type Modal = null | { k: 'buy'; trade?: Trade } | { k: 'sell' | 'stop' | 'edit'; trade: Trade } | { k: 'day'; day: string } | { k: 'flow'; out: boolean }
  | { k: 'delTrade'; trade: Trade } | { k: 'delFill'; trade: Trade; fill: string };

export function App() {
  const { s } = useStore();
  const [tab, setTab] = useState<Tab>('home');
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [laid, setLaid] = useState<string | null>(null);

  useEffect(() => {
    const h = document.documentElement;
    h.lang = s.lang; h.dir = s.lang === 'ar' ? 'rtl' : 'ltr';
    h.dataset.theme = s.theme;
    document.title = t('app');
  }, [s.lang, s.theme]);
  useEffect(() => { scrollTo(0, 0); }, [tab, openId]);

  if (!s.flows.length) return <Welcome />;
  const trade = s.trades.find(x => x.id === openId);
  const close = () => setModal(null);
  const go = (x: Tab) => { setTab(x); setOpenId(null); };
  const removeFill = (tr: Trade, id: string) => {
    const fills = tr.fills.filter(f => f.id !== id);
    update(x => ({ trades: x.trades.map(y => y.id === tr.id ? { ...y, fills } : y) }));
  };

  return <>
    {(corrupt || saveFailed) && <p class="alert" role="alert">{t(saveFailed ? 'saveFail' : 'corrupt')}</p>}
    <main>
      {trade ? <Detail trade={trade} onBack={() => setOpenId(null)} setModal={setModal} />
        : tab === 'home' ? <Home setModal={setModal} open={setOpenId} laid={laid} />
        : tab === 'trades' ? <Trades open={setOpenId} />
        : tab === 'record' ? <Record /> : <Settings setModal={setModal} />}
    </main>
    <nav aria-label={t('app')}>
      {([['home', 'wall'], ['trades', 'list'], ['+', 'plus'], ['record', 'book'], ['settings', 'gear']] as const).map(([k, icon]) => k === '+'
        ? <button key={k} class="add" aria-label={t('newTrade')} onClick={() => setModal({ k: 'buy' })}><Icon name="plus" size={28} /></button>
        : <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}><Icon name={icon} /><span>{t(k)}</span></button>)}
    </nav>
    {modal?.k === 'buy' && <BuyForm trade={modal.trade} onClose={close} />}
    {modal?.k === 'sell' && <SellForm trade={modal.trade} onClose={close} />}
    {modal?.k === 'stop' && <StopForm trade={modal.trade} onClose={close} />}
    {modal?.k === 'edit' && <EditForm trade={modal.trade} onClose={close} />}
    {modal?.k === 'flow' && <FlowForm out={modal.out} onClose={close} />}
    {modal?.k === 'day' && <CloseDay day={modal.day} onClose={close} onDone={k => { setLaid(k); go('home'); close(); }} />}
    {modal?.k === 'delTrade' && <Confirm text={t('delTradeQ', { s: modal.trade.symbol })} action={t('delTrade')} onClose={close}
      onYes={() => { setOpenId(null); update(x => ({ trades: x.trades.filter(y => y.id !== modal.trade.id) })); }} />}
    {modal?.k === 'delFill' && <Confirm text={t('delFillQ')} action={t('del')} onClose={close} onYes={() => removeFill(modal.trade, modal.fill)} />}
  </>;
}

function Welcome() {
  const { s } = useStore();
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const v = parseNum(text), bad = !(v !== null && v > 0);
  return <main class="welcome scene">
    <button class="lang" onClick={() => update({ lang: s.lang === 'ar' ? 'en' : 'ar' })} lang={s.lang === 'ar' ? 'en' : 'ar'}>{s.lang === 'ar' ? 'English' : 'العربية'}</button>
    {corrupt && <p class="alert" role="alert">{t('corrupt')}</p>}
    <Logo size={104} />
    <h1>{t('app')}</h1><p class="lead">{t('welcome')}</p><p>{t('welcomeText')}</p>
    <form noValidate onSubmit={e => {
      e.preventDefault(); setTried(true); if (bad) return;
      update({ flows: [{ id: 'start', amount: v!, at: Date.now() }] });
      void navigator.storage?.persist?.();
    }}>
      <Field label={t('startCap')} value={text} onInput={setText} error={tried && bad ? t('e_pos') : ''} />
      <button class="btn main">{t('start')}</button>
    </form>
    <ImportButton />
    <Install />
  </main>;
}

function useWorth() {
  const { s, quotes } = useStore();
  const tot = totals(s);
  let open = 0, partial = false;
  for (const tr of s.trades) {
    const p = position(tr);
    if (!p.open) continue;
    const price = priceOf(tr, quotes);
    if (price === null) partial = true; else open += p.qty * price - p.cost;
  }
  return { ...tot, unrealized: open, worth: tot.settled + open, partial };
}

function Home({ setModal, open, laid }: { setModal: (m: Modal) => void; open: (id: string) => void; laid: string | null }) {
  const { s } = useStore();
  const w = useWorth();
  const today = dayKey(Date.now()), yesterday = shiftDay(today, -1);
  const list = useMemo(() => stones(s, s.feePct), [s]);
  const r = dayReport(s, today, s.dayLossPct, s.feePct);
  const done = !!s.days[today];
  const lateDay = !s.days[yesterday] && dayKey(s.flows[0].at) <= yesterday;
  const active = s.trades.filter(x => position(x).open);
  return <>
    <section class="scene">
      <header class="brand"><Logo /><span>{t('app')}</span><em>{t('streak', { n: streaks(list, today).current })}</em></header>
      <h1 class="worth"><small>{t('capitalNow')}</small><N>{money(w.worth)}</N></h1>
      <dl class="split">
        <div><dt>{t('cash')}</dt><dd><N>{money(w.cash)}</N></dd></div>
        <div><dt>{t('inTrades')}</dt><dd><N>{money(w.openCost)}</N></dd></div>
        <div><dt>{t('openPnl')}</dt><dd><N tone={w.unrealized}>{signed(w.unrealized)}</N></dd></div>
      </dl>
      {w.partial && <p class="fine">{t('partial')}</p>}
      {!list.length && <p class="wall-empty">{t('wallEmpty')}</p>}
      <Wall list={list} open={!done} laid={laid} />
    </section>
    <section class="page">
      <Install />
      {lateDay && <div class="suggest"><span>{t('yesterdayOpen')}</span><button class="btn small" onClick={() => setModal({ k: 'day', day: yesterday })}>{t('closeYesterday')}</button></div>}
      <div class="today">
        <div class="row"><h2>{t('todayRealized')}</h2><span class="fine">{t('ofGoal', { g: '' })}<N>{pct(s.goalPct)}</N></span></div>
        <p class="big"><N tone={r.realized}>{signed(r.realized)}</N> <N tone={r.realized}>{signedPct(r.pct)}</N></p>
        <div class="meter" aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, r.pct / s.goalPct * 100)) + '%' }} /></div>
        {r.limitHit ? <p class="notice bad">{t('limitHit', { l: pct(s.dayLossPct) })}</p> : r.pct >= s.goalPct && <p class="notice good">{t('goalReached')}</p>}
      </div>
      <h2>{t('todayRules')}</h2>
      <RuleList report={r} />
      {done ? <p class="notice good">{t('dayClosed')}</p> : <button class="btn main" onClick={() => setModal({ k: 'day', day: today })}>{t('closeDay')}</button>}
      <h2>{t('openTrades')}</h2>
      {active.length ? <TradeList list={active} open={open} /> : <p class="empty">{t('noOpen')}</p>}
      <PriceState />
    </section>
  </>;
}

function PriceState() {
  const { s, quotes } = useStore();
  const at = s.trades.filter(x => position(x).open).map(x => quotes[x.symbol]?.at ?? 0).filter(Boolean);
  if (!at.length && !priceError) return null;
  return <p class="fine">{priceError && t('offline') + '. '}{at.length > 0 && t('stale', { t: dateFmt(Math.min(...at)) })}</p>;
}

function TradeList({ list, open }: { list: Trade[]; open: (id: string) => void }) {
  const { s, quotes } = useStore();
  return <ul class="trades">{list.map(tr => {
    const p = position(tr), price = priceOf(tr, quotes);
    const gain = p.open ? (price === null ? null : p.qty * price - p.cost) : p.realized;
    const base = p.open ? p.cost : p.bought;
    return <li key={tr.id}><button onClick={() => open(tr.id)}>
      <span class="coin"><b dir="ltr">{tr.symbol}</b><small>{coinName(tr.symbol, s.lang)}</small></span>
      <span class="mid"><small>{t(p.open ? 'heldCost' : 'invested')}</small><N>{money(base)}</N></span>
      <span class="end">{gain === null ? '—' : <><N tone={gain}>{signed(gain)}</N><small><N tone={gain}>{signedPct(gain / base * 100)}</N></small></>}</span>
    </button></li>;
  })}</ul>;
}

function Trades({ open }: { open: (id: string) => void }) {
  const { s } = useStore();
  const [closed, setClosed] = useState(false);
  const list = s.trades.filter(x => position(x).open !== closed).sort((a, b) => position(b).lastAt - position(a).lastAt);
  return <section class="page top"><h1>{t('trades')}</h1>
    <Segment value={closed ? 'c' : 'o'} onChange={v => setClosed(v === 'c')} options={[['o', t('openTrades')], ['c', t('closedTrades')]]} label={t('trades')} />
    {list.length ? <TradeList list={list} open={open} /> : <p class="empty">{t(closed ? 'noClosed' : 'noOpen')}</p>}
    {!closed && <PriceState />}</section>;
}

function Segment<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div class="segment" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

function Track({ stop, avg, target, price }: { stop: number | null; avg: number; target: number | null; price: number | null }) {
  const pts = [stop, avg, target, price].filter((x): x is number => x !== null);
  const lo = Math.min(...pts), hi = Math.max(...pts);
  if (pts.length < 2 || hi === lo) return null;
  const x = (v: number) => 4 + (v - lo) / (hi - lo) * 92 + '%';
  return <div class="track" dir="ltr" aria-hidden="true">
    {price !== null && <i class={'fill ' + (price >= avg ? 'up' : 'down')} style={{ left: x(Math.min(avg, price)), right: `calc(100% - ${x(Math.max(avg, price))})` }} />}
    {stop !== null && <i class="mark down" style={{ left: x(stop) }} />}<i class="mark" style={{ left: x(avg) }} />
    {target !== null && <i class="mark up" style={{ left: x(target) }} />}{price !== null && <i class="dot" style={{ left: x(price) }} />}
  </div>;
}

function Detail({ trade, onBack, setModal }: { trade: Trade; onBack: () => void; setModal: (m: Modal) => void }) {
  const { s, quotes } = useStore();
  const p = position(trade), price = priceOf(trade, quotes), stop = currentStop(trade);
  const un = price === null ? null : p.qty * price - p.cost;
  const total = p.realized + (un ?? 0);
  const canRemove = (id: string) => trade.fills.length > 1 && trade.fills.some(f => f.side === 'buy' && f.id !== id)
    && !position({ ...trade, fills: trade.fills.filter(f => f.id !== id) }).oversold;
  const row = (label: string, v: preact.ComponentChildren) => <div><dt>{label}</dt><dd>{v}</dd></div>;
  return <section class="page top">
    <header class="detail-head"><button class="icon-btn" onClick={onBack} aria-label={t('back')}><Icon name="back" /></button>
      <h1><bdi dir="ltr">{trade.symbol}</bdi> <small>{coinName(trade.symbol, s.lang)}</small></h1></header>
    <p class="big"><N tone={total}>{signed(total)}</N> <N tone={total}>{signedPct(p.bought ? total / p.bought * 100 : 0)}</N></p>
    {p.open && <Track stop={stop} avg={p.avg} target={trade.target} price={price} />}
    {p.open && isMissing(trade.symbol) && trade.manualPrice === null && <p class="notice">{t('manual')}</p>}
    {p.open && <div class="actions"><button class="btn main" onClick={() => setModal({ k: 'sell', trade })}>{t('sell')}</button>
      <button class="btn" onClick={() => setModal({ k: 'buy', trade })}>{t('buyMore')}</button><button class="btn" onClick={() => setModal({ k: 'stop', trade })}>{t('moveStop')}</button></div>}
    <dl class="facts">
      {p.open && <>
        {row(t('avgEntry'), <N>{priceFmt(p.avg)}</N>)}{row(t('now'), price === null ? '—' : <N>{priceFmt(price)}</N>)}
        {row(t('stop'), stop === null ? '—' : <N>{priceFmt(stop)}</N>)}{row(t('target'), trade.target === null ? '—' : <N>{priceFmt(trade.target)}</N>)}
        {row(t('qty'), <N>{qtyFmt(p.qty)}</N>)}{row(t('heldCost'), <N>{money(p.cost)}</N>)}
        {row(t('value'), price === null ? '—' : <N>{money(p.qty * price)}</N>)}{row(t('unrealized'), un === null ? '—' : <N tone={un}>{signed(un)}</N>)}
        {stop !== null && row(t('lossAtStop'), <N>{money(Math.max(0, p.cost - p.qty * stop * (1 - s.feePct / 100)))}</N>)}
      </>}
      {row(t('invested'), <N>{money(p.bought)}</N>)}{row(t('realized'), <N tone={p.realized}>{signed(p.realized)}</N>)}
      {row(t('fee'), <N>{money(trade.fills.reduce((a, f) => a + f.fee, 0))}</N>)}
    </dl>
    {trade.note && <><h2>{t('noteL')}</h2><p dir="auto">{trade.note}</p></>}
    <h2>{t('history')}</h2>
    <ul class="fills">{[...p.steps].reverse().map(({ fill: f, realized }) => <li key={f.id}>
      <span><b>{t(f.side)}</b><small>{dateFmt(f.at)}</small></span>
      <span><N>{qtyFmt(f.qty)}</N><small>{t('price')} <N>{priceFmt(f.price)}</N></small></span>
      <span class="end"><N>{money(f.price * f.qty)}</N>{f.side === 'sell' && <small><N tone={realized}>{signed(realized)}</N></small>}</span>
      {canRemove(f.id) ? <button class="icon-btn" aria-label={t('del')} onClick={() => setModal({ k: 'delFill', trade, fill: f.id })}><Icon name="trash" size={20} /></button> : <i class="pad" />}
    </li>)}</ul>
    <div class="actions"><button class="btn quiet" onClick={() => setModal({ k: 'edit', trade })}>{t('editTrade')}</button><button class="btn quiet red" onClick={() => setModal({ k: 'delTrade', trade })}>{t('delTrade')}</button></div>
  </section>;
}

const STAGES = [5, 10, 25, 50, 100];
function Record() {
  const { s } = useStore();
  const w = useWorth(), st = stats(s);
  const list = useMemo(() => stones(s, s.feePct), [s]);
  const best = streaks(list, dayKey(Date.now())).best;
  const profit = w.worth - w.deposited;
  const row = (label: string, v: preact.ComponentChildren) => <div><dt>{label}</dt><dd>{v}</dd></div>;
  return <section class="page top"><h1>{t('record')}</h1>
    {w.deposited > 0 && <><h2>{t('stages')}</h2><p class="fine">{t('stagesHint')}</p>
      <ol class="stages">{STAGES.map(g => {
        const need = w.deposited * g / 100, ok = profit >= need;
        return <li key={g} class={ok ? 'ok' : ''}><N>+{g}%</N><N>{money(w.deposited + need)}</N><span>{ok ? t('reached') : <>{t('left', { a: '' })}<N>{money(need - profit)}</N></>}</span></li>;
      })}</ol></>}
    <h2>{t('results')}</h2>
    {st.closed ? <dl class="facts">{row(t('winRate'), <N>{pct(st.winRate, 0)}</N>)}{row(t('expectancy'), <N tone={st.expectancy}>{signed(st.expectancy)}</N>)}
      {row(t('avgWin'), <N tone={st.avgWin}>{signed(st.avgWin)}</N>)}{row(t('avgLoss'), <N tone={st.avgLoss}>{signed(st.avgLoss)}</N>)}</dl> : <p class="empty">{t('noClosed')}</p>}
    <h2>{t('days')}</h2>
    {list.length ? <><dl class="facts">{row(t('bestStreak'), t('nDays', { n: best }))}{row(t('discipline'), <N>{pct(list.filter(x => x.ok).length / list.length * 100, 0)}</N>)}</dl>
      <ul class="days">{[...list].reverse().map(d => <li key={d.key}><i class={'stone ' + (!d.ok ? 'hollow' : d.goal ? 'gold' : 'tone0')} />
        <span><b>{dateFmt(new Date(d.key + 'T12:00').getTime(), false)}</b>{d.report.violations.length > 0 && <small>{[...new Set(d.report.violations.map(v => v.rule))].map(r => `${t('broken')}: ${t(`r_${r}`)}`).join('، ')}</small>}
          {s.days[d.key].note && <small dir="auto">{s.days[d.key].note}</small>}</span>
        <N tone={d.report.realized}>{signed(d.report.realized)}</N></li>)}</ul></> : <p class="empty">{t('noDays')}</p>}
  </section>;
}

function PctField({ k, label, min, max }: { k: 'goalPct' | 'dayLossPct' | 'feePct'; label: string; min: number; max: number }) {
  const { s } = useStore();
  const [text, setText] = useState(plain(s[k]));
  const ok = (v: number | null) => v !== null && v >= min && v <= max;
  return <Field label={label} value={text} error={ok(parseNum(text)) ? '' : t('e_range', { a: min, b: max })}
    onInput={x => { setText(x); const v = parseNum(x); if (ok(v)) update({ [k]: v! } as Partial<State>); }} />;
}

function ImportButton() {
  const [next, setNext] = useState<State | null>(null);
  const [bad, setBad] = useState(false);
  const { s } = useStore();
  const pick = async (e: Event) => {
    const el = e.currentTarget as HTMLInputElement, file = el.files?.[0];
    if (!file) return;
    const st = parseState(await file.text());
    el.value = '';
    setBad(!st);
    if (st && !s.flows.length) update(st); else setNext(st);
  };
  return <><label class="btn quiet file">{t('import')}<input type="file" accept="application/json,.json" onChange={pick} /></label>
    {bad && <p class="err" role="alert">{t('importBad')}</p>}
    {next && <Confirm text={t('importQ')} action={t('replace')} onYes={() => update({ ...fresh(), ...next })} onClose={() => setNext(null)} />}</>;
}

function FontPicker() {
  const [state, setState] = useState<'' | 'busy' | 'bad'>('');
  const [, bump] = useState(0);
  const pick = async (e: Event) => {
    const el = e.currentTarget as HTMLInputElement, files = [...el.files ?? []];
    if (!files.length) return;
    setState('busy');
    const ok = await installFont(files);
    el.value = '';
    setState(ok ? '' : 'bad');
  };
  return <>
    <p>{fontName ? <>{t('fontOn', { f: '' }).replace(/\.$/, '')}<bdi dir="ltr">{fontName}</bdi></> : t('fontHow')}</p>
    <div class="actions">
      {!fontName && <a class="btn quiet" href="https://font.thmanyah.com" target="_blank" rel="noopener">{t('fontSite')}</a>}
      <label class="btn file">{t(state === 'busy' ? 'fontBusy' : 'fontPick')}<input type="file" multiple onChange={pick} /></label>
      {fontName && <button class="btn quiet" onClick={async () => { await removeFont(); setState(''); bump(n => n + 1); }}>{t('fontOff')}</button>}
    </div>
    {state === 'bad' && <p class="err" role="alert">{t('fontBad')}</p>}
  </>;
}

function Settings({ setModal }: { setModal: (m: Modal) => void }) {
  const { s } = useStore();
  const tot = totals(s);
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
    a.download = `midmak-${dayKey(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const x30 = (1 + s.goalPct / 100) ** 30;
  return <section class="page top"><h1>{t('settings')}</h1>
    <h2>{t('capital')}</h2>
    <dl class="facts"><div><dt>{t('deposited')}</dt><dd><N>{money(tot.deposited)}</N></dd></div><div><dt>{t('cash')}</dt><dd><N>{money(tot.cash)}</N></dd></div></dl>
    <div class="actions"><button class="btn" onClick={() => setModal({ k: 'flow', out: false })}>{t('deposit')}</button><button class="btn" onClick={() => setModal({ k: 'flow', out: true })}>{t('withdraw')}</button></div>
    <h2>{t('plan')}</h2>
    <PctField k="goalPct" label={t('goalPct')} min={0.1} max={20} />
    {s.goalPct >= 1 && <p class="notice">{t('goalNote', { g: plain(s.goalPct), x: x30 >= 10 ? Math.round(x30) : x30.toFixed(1) })}</p>}
    <div class="two"><PctField k="dayLossPct" label={t('dayLoss')} min={0.5} max={50} /><PctField k="feePct" label={t('feePct')} min={0} max={5} /></div>
    <h2>{t('look')}</h2>
    <Segment label={t('lang')} value={s.lang} onChange={lang => update({ lang })} options={[['ar', 'العربية'], ['en', 'English']]} />
    <Segment label={t('theme')} value={s.theme} onChange={theme => update({ theme })} options={[['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]]} />
    <h2>{t('font')}</h2><FontPicker />
    <h2>{t('install')}</h2><Install always />
    <h2>{t('data')}</h2><p>{t('dataNote')}</p>
    <div class="actions"><button class="btn" onClick={save}>{t('export')}</button><ImportButton /></div>
    <p class="fine">{t('priceSrc')}</p>
  </section>;
}
