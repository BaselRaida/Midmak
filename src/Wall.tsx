import { useMemo } from 'preact/hooks';
import type { Stone } from './calc.ts';
import { t } from './lib.tsx';

const WIDTHS = [4, 3, 5, 3, 4, 5, 3];
const SHOWN = 6;

/** Seven days make one course; courses stack from the ground up. */
export function Wall({ list, open, laid }: { list: Stone[]; open: boolean; laid: string | null }) {
  const courses = useMemo(() => {
    const cells: (Stone | 'today')[] = open ? [...list, 'today'] : [...list];
    const rows: (Stone | 'today')[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows.map((r, i) => ({ r, i })).slice(-SHOWN);
  }, [list, open]);
  const ok = list.filter(s => s.ok).length;
  return <div class="wall" role="img" aria-label={t('wallLabel', { ok, bad: list.length - ok })}>
    {courses.map(({ r, i }) => <div class="course" key={i}>
      {WIDTHS.map((_, c) => {
        const cell = r[c], grow = WIDTHS[(c + i * 3) % 7];
        const cls = !cell ? 'gap' : cell === 'today' ? 'today' : !cell.ok ? 'hollow' : cell.goal ? 'gold' : 'tone' + ((c * 2 + i) % 3);
        return <i key={c} style={{ flexGrow: grow }} class={`stone ${cls}${cell && cell !== 'today' && cell.key === laid ? ' laid' : ''}`} />;
      })}
    </div>)}
  </div>;
}
