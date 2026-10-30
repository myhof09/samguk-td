// 무기 각성: an awakened skill in words (the info card, the codex, docs/awakening-skills.md via scripts/awaken-docs.ts).
import type { Awaken, Fx } from '../../config/weapons';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const n = (v: number) => String(Math.round(v * 100) / 100);

/** When it goes off. */
export function awakenTrigger(a: Awaken): string {
  return a.trig.n ? `공격 ${a.trig.n}번마다` : `${a.trig.t}초마다 (사거리 안 적이 가장 몰린 곳)`;
}

/** What it does, in plain words (no numbers). */
export function awakenPlain(fx: Fx): string {
  const p: string[] = [];
  if (fx.area) p.push('대상 둘레의 적을 한꺼번에 침');
  if (fx.line) p.push('대상을 꿰뚫고 뒤까지 뻗는 일직선 공격');
  if (fx.chain) p.push('적에서 적으로 튀며 이어지는 공격');
  if (fx.multi) p.push('대상을 몇 번 더 연달아 침');
  if (fx.burn) p.push('맞은 적을 불태움');
  if (fx.exec) p.push('거의 쓰러진 적은 바로 처치 (보스 제외)');
  if (fx.slow) p.push(fx.slow.r ? '주변 적을 느리게 함' : '맞은 적을 느리게 함');
  if (fx.knock) p.push('맞은 적을 길 뒤로 밀어냄');
  if (fx.brk) p.push(fx.brk.r ? '주변 적의 방어를 깨뜨려 모두에게 더 아프게 맞게 함' : '맞은 적의 방어를 깨뜨려 모두에게 더 아프게 맞게 함');
  if (fx.aura) p.push(fx.aura.haste ? '자기 구역 아군 장수의 공격이 빨라짐' : '자기 구역 아군 장수의 공격력이 오름');
  return p.join(', ');
}

/** Its numbers (x = his own normal hit). */
export function awakenNums(fx: Fx): string {
  const p: string[] = [];
  if (fx.area) p.push(`범위 ${fx.area.r}칸 ×${n(fx.area.mult)}`);
  if (fx.line) p.push(`직선 +${fx.line.len}칸 (폭 ${fx.line.w}) ×${n(fx.line.mult)}`);
  if (fx.chain) p.push(`연쇄 ${fx.chain.n}번 (${fx.chain.jump}칸) ×${n(fx.chain.mult)}, 튈 때마다 ${pct(fx.chain.decay)}`);
  if (fx.multi) p.push(`추가 ${fx.multi.hits}타 ×${n(fx.multi.mult)}`);
  if (fx.burn) p.push(`화상 ${fx.burn.sec}초 초당 ×${n(fx.burn.dps)}`);
  if (fx.exec) p.push(`처치선 체력 ${pct(fx.exec.below)}`);
  if (fx.slow) p.push(`감속 ${pct(fx.slow.pct)} ${fx.slow.sec}초${fx.slow.r ? ` (반경 ${fx.slow.r}칸)` : ''}`);
  if (fx.knock) p.push(`밀어냄 ${fx.knock.tiles}칸`);
  if (fx.brk) p.push(`방어 파괴 +${pct(fx.brk.pct)} ${fx.brk.sec}초${fx.brk.r ? ` (반경 ${fx.brk.r}칸)` : ''}`);
  if (fx.aura) p.push(`아군 ${fx.aura.haste ? '공격 속도' : '공격력'} +${pct((fx.aura.atk ?? fx.aura.haste)!)} ${fx.aura.sec}초`);
  return p.join(' · ');
}

/** The spirit's motion for an awakened skill (its main effect). */
export type SpiritMotion = 'chain' | 'pierce' | 'whirl' | 'slash' | 'volley' | 'combo' | 'flame' | 'seal' | 'rally';
export function spiritMotion(a: Awaken, ranged: boolean): SpiritMotion {
  const f = a.fx;
  if (f.chain) return 'chain';
  if (f.line) return 'pierce';
  if (f.area) return f.area.r >= 1.5 ? 'whirl' : 'slash';
  if (f.multi) return ranged ? 'volley' : 'combo';
  if (f.burn) return 'flame';
  if (f.brk || f.slow) return 'seal';
  return 'rally';
}
