// The shared UI kit (docs/ui-kit.md): every button / select / slider / toggle in the game's code is one of its
// components, and no selected / ON / pressed state is a flat light-gold fill. A new control that bypasses the kit
// fails here: give it a kit class (and the look comes with it).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', 'src');
/** A control is in the kit when it has one of these classes. */
const KIT = ['wbtn', 'tgl', 'hero', 'tile', 'icon', 'linkbtn'];
const SELECT_KIT = 'uisel';

const files: string[] = [];
(function walk(d: string) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.ts$/.test(f) && !/\.d\.ts$/.test(f)) files.push(p);
  }
})(ROOT);
const at = (p: string, s: string, i: number) => `${relative(ROOT, p).split('\\').join('/')}:${s.slice(0, i).split('\n').length}`;
/** The static words of a class attribute (template parts `${...}` dropped). */
const words = (c: string) => c.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);
const inKit = (c: string) => words(c).some((w) => KIT.includes(w));

describe('UI kit: every control uses the shared components', () => {
  it('buttons: markup, el() and createElement all carry a kit class', () => {
    const bad: string[] = [];
    for (const p of files) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/<button\b([^>]*)>/g)) {
        const c = /class="([^"]*)"/.exec(m[1]);
        if (!c || !inKit(c[1])) bad.push(`${at(p, s, m.index!)} <button${m[1]}>`);
      }
      for (const m of s.matchAll(/\bel\('button'(?:,\s*['`]([^'`]*)['`])?/g)) if (!inKit(m[1] ?? '')) bad.push(`${at(p, s, m.index!)} el('button', '${m[1] ?? ''}')`);
      for (const m of s.matchAll(/createElement\('button'\)/g)) {
        const c = /className\s*=\s*['`]([^'`]*)['`]/.exec(s.slice(m.index!, m.index! + 400));
        if (!c || !inKit(c[1])) bad.push(`${at(p, s, m.index!)} createElement('button') without a kit className`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('dropdowns are select.uisel; sliders come from controls.ts (input.uirange); no raw checkboxes', () => {
    const bad: string[] = [];
    for (const p of files) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/<select\b([^>]*)>/g)) if (!words(/class="([^"]*)"/.exec(m[1])?.[1] ?? '').includes(SELECT_KIT)) bad.push(`${at(p, s, m.index!)} <select${m[1]}>`);
      for (const m of s.matchAll(/createElement\('select'\)/g)) {
        const c = /className\s*=\s*'([^']*)'/.exec(s.slice(m.index!, m.index! + 300));
        if (!c || !words(c[1]).includes(SELECT_KIT)) bad.push(`${at(p, s, m.index!)} createElement('select') without uisel`);
      }
      for (const m of s.matchAll(/type=["']checkbox["']|\.type\s*=\s*'checkbox'/g)) bad.push(`${at(p, s, m.index!)} a raw checkbox (use toggleBtn)`);
      for (const m of s.matchAll(/type=["']range["']|\.type\s*=\s*'range'/g)) if (!p.endsWith('controls.ts')) bad.push(`${at(p, s, m.index!)} a raw slider (use rangeInput)`);
      // a radio pair is only the hidden half of a segmented control whose labels are kit buttons
      for (const m of s.matchAll(/<input type="radio"[^>]*>/g)) if (!/class="ssort"/.test(m[0])) bad.push(`${at(p, s, m.index!)} a raw radio`);
    }
    expect(bad).toEqual([]);
  });

  it('CSS: no selected / ON / pressed state paints a flat light-gold fill', () => {
    const css = readFileSync(join(ROOT, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const GOLD = /#f2c14e|#f9a825|#f0d488|#e9c46a|#f3d98e|#ffd54f|var\(--gold-hi\)|var\(--gold\)\b/i;
    const bad: string[] = [];
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1].trim();
      if (!/(\.on\b|\.active\b|\.selected\b|\.merging\b|:checked|:active|\[aria-pressed)/.test(sel)) continue;
      const bg = /(?:^|;)\s*background(?:-color|-image)?\s*:([^;]*)/.exec(m[2]);
      if (bg && GOLD.test(bg[1])) bad.push(`${sel.replace(/\s+/g, ' ').slice(0, 120)} { background:${bg[1].trim()} }`);
    }
    expect(bad).toEqual([]);
  });
});

// phones in a game: the three button sizes are defined once (docs/ui-kit.md "Sizes"; ui-audit checks the rendered heights)
describe('button sizes (phone, in game)', () => {
  it('L / M / S are defined once, in css px and in stage px', () => {
    const css = readFileSync('src/style.css', 'utf8');
    for (const v of ['--btn-l', '--btn-m', '--btn-s', '--btn-gap']) expect(css.match(new RegExp(`${v}:`, 'g'))?.length).toBe(2);
    expect(readFileSync('docs/ui-kit.md', 'utf8')).toMatch(/## Sizes/);
  });
});
