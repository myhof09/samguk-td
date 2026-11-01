// 무기 각성 design docs from scripts/awaken-data.ts (the weapons and skills), scripts/awaken-result.json (the DPS
// measurement of scripts/awaken-dps.ts) and scripts/awaken-kills-result.json (scripts/awaken-kills.ts: rolls per
// round in bot games). Writes docs/weapons.md, docs/awakening-skills.md and docs/weapon-prompts.md.
//   npx tsx scripts/awaken-docs.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { GENERALS } from '../config/balance';
import { BALANCE } from '../config/balance';
import { AWAKEN } from '../config/weapons';
import { awakenNums as nums, awakenPlain as plain, awakenTrigger as trig } from '../src/game/weaponText';

const res = JSON.parse(readFileSync(new URL('./awaken-result.json', import.meta.url), 'utf8')) as { rows: { id: string; skill: number; total: number; own: number; team: number; aura: number }[] };
const kills = JSON.parse(readFileSync(new URL('./awaken-kills-result.json', import.meta.url), 'utf8')) as Record<string, { rolls: number; fieldRounds: number; perRound: number | null }>;
const TIERS = [
  ['ancient', '고대', 100, 0.25],
  ['legend', '전설', 55, 0.25],
  ['rare', '영웅', 40, 0.3],
] as const;
const CAT: Record<string, string> = { sword: '검병', spear: '창병', cavalry: '기병', bow: '궁병', strategist: '책사' };
const pct = (v: number) => `${Math.round(v * 100)}%`;
const gen = (id: string) => Object.values(GENERALS).flat().find((g) => g.id === id)!;
const rowsOf = (tier: string) => AWAKEN.filter((a) => GENERALS[tier as 'rare'].some((g) => g.id === a.id));

// ---------------------------------------------------------------- docs/weapons.md
let w = `# 무기 각성: 전용 무기\n\n영웅 · 전설 · 고대 장수 53명의 전용 무기. 이름난 무기가 있으면 그 이름을, 없으면 장수에 맞게 지은 이름(창작)을 쓴다.\n설계 자료: \`scripts/awaken-data.ts\` (이 문서는 \`npx tsx scripts/awaken-docs.ts\`로 만듦). 아이콘 프롬프트: [weapon-prompts.md](weapon-prompts.md).\n\n`;
for (const [tier, ko] of TIERS) {
  w += `## ${ko} (${rowsOf(tier).length}명)\n\n| 장수 | 병종 | 무기 | 종류 | 모양 | 이름 |\n|---|---|---|---|---|---|\n`;
  for (const a of rowsOf(tier)) {
    const g = gen(a.id);
    w += `| ${g.name} | ${CAT[g.category]} | **${a.weapon}** (${a.hanja}) | ${a.type} | ${a.look} | ${a.made ? '창작' : '전해지는 이름'} |\n`;
  }
  w += '\n';
}
writeFileSync('docs/weapons.md', w);

// ---------------------------------------------------------------- docs/awakening-skills.md
let d = `# 무기 각성: 각성 스킬\n\n2026-10-30부터 게임에 들어감 (데이터: \`config/weapons.ts\`, 확률 · 공격력: \`BALANCE.awaken\`). 각성한 장수는 공격력이 오르고(영웅 +30%, 전설 · 고대 +25%, 다른 강화와 곱으로), 원래 스킬은 그대로 두고 각성 스킬이 하나 더 붙는다.\n각성 스킬은 공통 효과(범위, 관통 직선, 화상, 감속, 연쇄, 연타, 처치, 받는 피해 증가, 아군 강화, 밀어내기) 중 둘~셋을 묶었고, 같은 묶음 + 같은 발동 방식을 쓰는 장수는 없다.\n금지: 골드 · 경제 효과, 성 체력 효과, 보스 즉사, 보스 기절 0.3초 초과 (각성 스킬에는 기절이 없음).\n\n`;
d += `## 표 읽는 법\n\n- **×숫자**: 그 장수의 평소 한 방 피해에 곱하는 배수 (상성 · 받는 피해 증가 등은 평소처럼 적용).\n- **DPS 증가**: 각성 전 대비. 공격력 상승과 각성 스킬을 합친 값 = (1 + 공격력 상승) × (1 + 스킬 몫) - 1. 괄호 안이 스킬 몫.\n- 측정: \`scripts/awaken-dps.ts\`. 장수 혼자 서 있을 수 있는 칸 4곳에서 40초씩, 모든 병종의 적이 줄지어 오는 허수아비 웨이브 (영웅 · 전설 체력 20만 · 200만, 고대 200만 · 2000만, 평균; 적이 다 죽지 않게 해서 처리량을 봄). 각성 스킬은 시뮬 위에서 그의 실제 공격('shot')에 맞춰 발동시켰다.\n- 감속 · 밀어내기 · 받는 피해 증가는 그 장수 자신이 얻은 비율만큼 곁의 같은 등급 장수 3명(등급 평균 피해)도 얻는다고 보고 더했다. 아군 강화는 강화 비율 × 유지 시간 비율 × 같은 등급 장수 3명.\n- 스킬 몫은 등급마다 약 20%로 맞췄다 (각 등급 평균의 ±15% 안). 합계가 +70%를 넘는 장수는 없다.\n\n`;
for (const [tier, ko] of TIERS) {
  const l = rowsOf(tier);
  const rs = l.map((a) => res.rows.find((r) => r.id === a.id)!);
  const avg = rs.reduce((s, r) => s + r.skill, 0) / rs.length;
  d += `## ${ko}\n\n스킬 몫 평균 ${pct(avg)} · DPS 증가 ${pct(Math.min(...rs.map((r) => r.total)))}~${pct(Math.max(...rs.map((r) => r.total)))}\n\n| 장수 | 무기 | 각성 스킬 | 효과 | 발동 | 수치 | DPS 증가 |\n|---|---|---|---|---|---|---|\n`;
  for (const a of l) {
    const r = res.rows.find((x) => x.id === a.id)!;
    const flag = r.total > 0.7 ? ' ⚠' : Math.abs(r.skill / avg - 1) > 0.15 ? ' (±15% 밖)' : '';
    d += `| ${gen(a.id).name} | ${a.weapon} | **${a.skill}** | ${plain(a.fx)} | ${trig(a)} | ${nums(a.fx)} | +${pct(r.total)} (${pct(r.skill)})${flag} |\n`;
  }
  d += '\n';
}
d += `## 각성 확률\n\n규칙: 그 장수가 일반 · 희귀 · 정예 · 전설 · 보스 적에게 마지막 일격을 넣으면 한 번 굴림 (갈라져 나온 적, 골드 0인 적은 제외). 감속 · 약화를 거는 장수(책사 전원 ${BALANCE.awaken.supportStrategist}초, 조인 · 서황 · 고순 · 강유 · 장료는 각자의 효과 시간)는 자기 공격의 표식이 남은 적이 쓰러질 때도 한 번 (적 하나당 장수 하나 한 번). 보정 · 천장 없음. 한 판에 장수 이름당 한 번, 플레이어별 (합성해도 유지). 굴림은 따로 쓰는 난수 줄기로 해서 게임의 다른 난수를 밀지 않는다.\n\n`;
d += `확률은 장수마다 따로: 0.65 / (목표 라운드 × 그 장수의 굴림/라운드). 목표는 배치부터 영웅 약 40, 전설 약 55, 고대 약 100라운드이고, × 0.65로 한 판(90라운드) 전체에서 플레이어 한 명당 각성이 평균 3~5번이 되게 맞췄다 (\`scripts/awaken-game.ts\`로 실제 게임을 돌려 확인: 새 시드 30판 평균 3.8번, 바꾸기 전 16.7번). 2026-10-30에 모든 확률을 다시 1/3로 줄였다 (같은 비율): 한 판 플레이어 한 명당 2인 4.67 → 2.08번 (20판), 4인 7.22 → 2.95번 (10판). 굴림/라운드는 \`scripts/awaken-kills.ts\`가 실제 시뮬레이션이 굴리는 횟수를 그대로 센 값 (스마트 봇 2인 협동 40판, 성 무적이라 모두 90라운드까지; 필드 라운드 100 미만인 장수는 등급 평균). 같은 장수 여러 장은 굴림 하나를 같이 쓴다. 표는 \`BALANCE.awaken.chance\`.\n\n`;
for (const [tier, ko, T] of TIERS) {
  d += `### ${ko} (목표 약 ${T}라운드 × 0.65)\n\n| 장수 | 굴림당 확률 | 굴림/라운드 (봇) | 필드 라운드 (봇 40판) |\n|---|---|---|---|\n`;
  for (const a of rowsOf(tier)) {
    const name = gen(a.id).name;
    const k = kills[name];
    d += `| ${name} | ${(BALANCE.awaken.chance[name] * 100).toFixed(2)}% | ${(k?.perRound ?? 0).toFixed(2)} | ${k?.fieldRounds ?? 0}${(k?.fieldRounds ?? 0) < 100 ? ' (적음: 등급 평균)' : ''} |\n`;
  }
  d += '\n';
}
d += `## 확인할 점\n\n- 아군 강화 · 감속 · 받는 피해 증가의 몫은 '곁에 같은 등급 장수 3명'이라는 가정에 기댄다. 지원형(노숙 · 순욱 · 손권 · 유비 · 조조)은 실제 배치에 따라 더 크거나 작다.\n- 허수아비 웨이브는 처리량(DPS)만 본다. 처치선(체력 몇 % 이하 즉시 처치)은 체력이 아주 많은 허수아비에서는 덜 터져서 실제 게임에서는 조금 더 셀 수 있다.\n`;
writeFileSync('docs/awakening-skills.md', d);

// ---------------------------------------------------------------- docs/weapon-prompts.md
const order = TIERS.flatMap(([tier]) => rowsOf(tier));
const HEAD = '1536 x 1024 px, transparent background, 5 x 2 grid of equal slots, one weapon per slot, centered, same scale and lighting, painterly game-icon style matching the attached image, no text, numbers or borders';
let p = `# 무기 아이콘 프롬프트 (GPT)\n\n10개씩 한 장, 5 × 2 칸 (윗줄 1~5, 아랫줄 6~10, 왼쪽부터). 스타일 기준 이미지를 함께 붙여 넣는다. 마지막 장은 ${order.length % 10}개뿐이라 나머지 칸은 비워 둔다.\n무기 목록: [weapons.md](weapons.md).\n\n`;
for (let i = 0; i < order.length; i += 10) {
  const part = order.slice(i, i + 10);
  const sheet = i / 10 + 1;
  p += `## ${sheet}장 (${part.map((a) => gen(a.id).name).join(', ')})\n\n| 칸 | 장수 | 무기 |\n|---|---|---|\n`;
  part.forEach((a, j) => (p += `| ${j + 1} | ${gen(a.id).name} | ${a.weapon} |\n`));
  p += `\n\`\`\`text\n${HEAD}${part.length < 10 ? `, slots ${part.length + 1} to 10 left empty` : ''}\n\n${part.map((a, j) => `${j + 1}. ${a.lookEn}`).join('\n')}\n\`\`\`\n\n`;
}
writeFileSync('docs/weapon-prompts.md', p);
console.log('docs/weapons.md, docs/awakening-skills.md, docs/weapon-prompts.md');
