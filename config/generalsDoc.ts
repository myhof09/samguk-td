// The generated sections of docs/generals.md (between "<!-- generated: name -->" and "<!-- /generated -->").

import { GENERALS } from './balance';
import { BOSS_RULES_EN, GENERAL_TEXT } from './generalText';

const TITLE = { ancient: 'Ancient (purple-red ring)', legend: 'Legend (gold ring)', rare: 'Rare (purple ring)' } as const;

function tables(): string {
  return (['ancient', 'legend', 'rare'] as const)
    .map((tier) => {
      const rows = GENERALS[tier].map((g) => {
        const t = GENERAL_TEXT[g.id];
        return `| ${g.id} | ${g.name} | ${g.category} | ${t.en} | ${t.ko} | ${t.fx} |`;
      });
      return [`## ${TITLE[tier]}`, '', '| id | General | Cat | Skill | 설명 (툴팁) | Effect (what you see) |', '|---|---|---|---|---|---|', ...rows].join('\n');
    })
    .join('\n\n');
}

const SECTIONS: Record<string, () => string> = {
  boss: () => BOSS_RULES_EN.map((l) => `- ${l}`).join('\n'),
  tables,
};

/** The doc with every generated section replaced (the rest of the text is kept). */
export function generalsDoc(doc: string): string {
  return doc.replace(/<!-- generated: (\w+) -->\n[\s\S]*?<!-- \/generated -->/g, (_m, name: string) => {
    const f = SECTIONS[name];
    if (!f) throw new Error(`unknown generated section ${name}`);
    return `<!-- generated: ${name} -->\n${f()}\n<!-- /generated -->`;
  });
}

