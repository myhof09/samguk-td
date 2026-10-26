// In-game credits are read from docs/credits.md: tables with Author + License columns only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCredits } from '../src/game/creditsdata';

describe('credits', () => {
  it('splits CC-BY (required) and CC0 (thanks), skips tables without an Author column', () => {
    const md = [
      '| What | Source | License | Size |',
      '|---|---|---|---|',
      '| SDXL | huggingface.co/x | CreativeML | 6 GB |',
      '',
      '| Work | Author | Source | License | Used for |',
      '|---|---|---|---|---|',
      '| Colossal Boss Battle Theme | Matthew Pablo | opengameart.org/content/colossal-boss-battle-theme | CC-BY 3.0 | final |',
      '| Epic Boss Battle | Juhani Junkala | opengameart.org/content/boss-battle-music | CC0 | boss |',
      '',
      '| Source (official page) | Author | License | Used for (sprite names) |',
      '|---|---|---|---|',
      '| opengameart.org/content/air-whoosh | pyranostudios | CC0 | whoosh |',
    ].join('\n');
    const { required, thanks } = parseCredits(md);
    expect(required).toEqual([{ work: 'Colossal Boss Battle Theme', author: 'Matthew Pablo', source: 'opengameart.org/content/colossal-boss-battle-theme', license: 'CC-BY 3.0' }]);
    expect(thanks.map((t) => t.work)).toEqual(['Epic Boss Battle', 'Air whoosh']);
  });

  it('the real docs/credits.md parses (all SFX are CC0 thanks)', () => {
    const { thanks } = parseCredits(readFileSync('docs/credits.md', 'utf8'));
    expect(thanks.length).toBeGreaterThan(10);
    expect(thanks.some((t) => t.author === 'Kenney')).toBe(true);
  });
});
