/**
 * Thmanyah's files may not be redistributed, so the app never ships them. The user picks the
 * official download (the zip as it is, or loose font files) and it is kept on this device only.
 */
interface Stored { name: string; weight: string; data: ArrayBuffer }
interface Candidate { name: string; weight: number; data: ArrayBuffer }

const FAMILY = 'Thmanyah', MAX_BYTES = 60e6;
export let fontName: string | null = null;
let faces: FontFace[] = [];

function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    const open = indexedDB.open('midmak-font', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode), req = run(tx.objectStore('files'));
      tx.oncomplete = () => { open.result.close(); ok(req.result); };
      tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}

const isFont = (name: string) => /\.(otf|ttf|woff2?)$/i.test(name) && !/(^|\/)(__MACOSX|\.)/.test(name);

/** Weight from the OS/2 table; compressed web fonts fall back to the file name. */
function weightOf(name: string, data: ArrayBuffer): number {
  const v = new DataView(data), tag = (o: number) => String.fromCharCode(...new Uint8Array(data, o, 4));
  if (data.byteLength > 12 && (tag(0) === 'OTTO' || v.getUint32(0) === 0x10000))
    for (let i = 0; i < v.getUint16(4); i++)
      if (tag(12 + i * 16) === 'OS/2') return v.getUint16(v.getUint32(12 + i * 16 + 8) + 4);
  const n = name.toLowerCase();
  return /black|heavy/.test(n) ? 900 : /bold/.test(n) ? 700 : /medium/.test(n) ? 500 : /light|thin/.test(n) ? 300 : 400;
}

async function unzip(data: ArrayBuffer): Promise<Candidate[]> {
  const v = new DataView(data), out: Candidate[] = [];
  let end = data.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  let at = v.getUint32(end + 16, true), total = 0;
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), full = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(data, at + 46, nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!isFont(name) || (total += full) > MAX_BYTES) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = data.slice(start, start + size);
    const body = method === 0 ? raw : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    out.push({ name, weight: weightOf(name, body), data: body });
  }
  return out;
}

async function apply(files: Stored[]) {
  const next = await Promise.all(files.map(f => new FontFace(FAMILY, f.data, { weight: f.weight }).load()));
  faces.forEach(f => document.fonts.delete(f));
  next.forEach(f => document.fonts.add(f));
  faces = next;
  fontName = files[0]?.name ?? null;
}

export async function installFont(list: File[]): Promise<boolean> {
  try {
    let found: Candidate[] = [];
    for (const f of list) {
      if (f.size > MAX_BYTES) continue;
      const data = await f.arrayBuffer();
      if (isFont(f.name)) found.push({ name: f.name, weight: weightOf(f.name, data), data });
      else found = found.concat(await unzip(data));
    }
    const upright = found.filter(f => !/italic/i.test(f.name));
    const sans = upright.filter(f => /sans/i.test(f.name));
    const pool = sans.length ? sans : upright;
    if (!pool.length) return false;
    const near = (w: number) => pool.reduce((a, b) => Math.abs(b.weight - w) < Math.abs(a.weight - w) ? b : a);
    const text = near(500), bold = near(700);
    const label = (n: string) => n.split('/').pop()!.replace(/\.\w+$/, '');
    const files: Stored[] = text === bold
      ? [{ name: label(bold.name), weight: '100 900', data: bold.data }]
      : [{ name: label(bold.name), weight: '600 900', data: bold.data }, { name: label(text.name), weight: '100 599', data: text.data }];
    await apply(files);
    await db('readwrite', s => s.put(files, 'fonts'));
    return true;
  } catch { return false; }
}
export async function restoreFont() {
  try { const files = await db<Stored[] | undefined>('readonly', s => s.get('fonts')); if (files?.length) await apply(files); } catch { /* the bundled font stays */ }
}
export async function removeFont() {
  await apply([]);
  try { await db('readwrite', s => s.delete('fonts')); } catch { /* nothing was stored */ }
}
