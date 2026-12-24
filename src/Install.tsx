import { useEffect, useState } from 'preact/hooks';
import { Icon, Logo, t } from './lib.tsx';

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
const HIDDEN = 'midmak-install-hidden';
let offer: InstallEvent | null = null;
let installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

// Chrome may fire this before the first render, so listen as soon as the module loads.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; emit(); });
addEventListener('appinstalled', () => { installed = true; offer = null; emit(); });

const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const wasHidden = () => { try { return localStorage.getItem(HIDDEN) === '1'; } catch { return false; } };

/** The banner appears only when it can help and can be dismissed; `always` is the Settings version. */
export function Install({ always }: { always?: boolean }) {
  const [, bump] = useState(0);
  const [hidden, setHidden] = useState(wasHidden);
  useEffect(() => { const f = () => bump(n => n + 1); subs.add(f); f(); return () => { subs.delete(f); }; }, []);
  if (installed) return always ? <p class="notice good">{t('installed')}</p> : null;
  if (!always && (hidden || (!offer && !isApple))) return null;
  const install = async () => {
    const e = offer;
    if (!e) return;
    offer = null; // the browser allows each offer to be used once
    await e.prompt();
    await e.userChoice;
    emit();
  };
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDDEN, '1'); } catch { /* shows again next time */ } };
  return <aside class="install" aria-label={t('install')}>
    {!always && <><Logo size={40} /><button type="button" class="icon-btn" onClick={hide} aria-label={t('close')}><Icon name="x" size={20} /></button></>}
    <p>{always ? '' : <b>{t('installWhy')}</b>} {offer ? '' : t(isApple ? 'installApple' : 'installMenu')}</p>
    {offer && <button type="button" class="btn main" onClick={install}>{t('install')}</button>}
  </aside>;
}
