// Global edition inside a third-party iframe (itch.io): browsers may block localStorage / sessionStorage there (reading the
// property itself throws, or setItem does). The game already copes with blocked storage (defaults, a new id per visit);
// this makes it nicer: when storage does not work, an in-memory Storage takes its place, and its content is kept in
// window.name (which survives a reload of the same frame - the language switch reloads the page). Nothing changes when
// storage works. Imported first by main.ts; a no-op outside the global build.
declare const __GLOBAL__: boolean | undefined;

const PREFIX = '@samguk-mem:';

class MemStorage implements Storage {
  private m = new Map<string, string>();
  constructor(private save: () => void) {}
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
    this.save();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
    this.save();
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
    this.save();
  }
  [name: string]: unknown;
  dump() {
    return Object.fromEntries(this.m);
  }
  load(o: Record<string, string>) {
    for (const [k, v] of Object.entries(o)) this.m.set(k, String(v));
  }
}

function works(kind: 'localStorage' | 'sessionStorage'): boolean {
  try {
    const s = window[kind];
    s.setItem('__samguk_probe', '1');
    s.removeItem('__samguk_probe');
    return true;
  } catch {
    return false;
  }
}

if (typeof __GLOBAL__ !== 'undefined' && __GLOBAL__) {
  const broken = (['localStorage', 'sessionStorage'] as const).filter((k) => !works(k));
  if (broken.length) {
    let saved: { l?: Record<string, string>; s?: Record<string, string> } = {};
    try {
      if (window.name.startsWith(PREFIX)) saved = JSON.parse(window.name.slice(PREFIX.length));
    } catch {
      /* a foreign window.name */
    }
    const stores: Partial<Record<'l' | 's', MemStorage>> = {};
    const save = () => {
      try {
        if (window.name === '' || window.name.startsWith(PREFIX)) window.name = PREFIX + JSON.stringify({ l: stores.l?.dump() ?? saved.l, s: stores.s?.dump() ?? saved.s });
      } catch {
        /* window.name not writable */
      }
    };
    for (const k of broken) {
      const slot = k === 'localStorage' ? 'l' : 's';
      const mem = new MemStorage(save);
      mem.load(saved[slot] ?? {});
      stores[slot] = mem;
      try {
        Object.defineProperty(window, k, { value: mem, configurable: true });
      } catch {
        /* cannot be replaced: the game's own try / catch defaults apply */
      }
    }
  }
}
