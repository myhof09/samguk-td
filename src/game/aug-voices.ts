// 증강 개인 SFX anti-spam: a voice limit and a minimum gap per sound type. Pure (no audio, no DOM) so it is testable;
// preallocated rings, nothing allocated per sound. Times in seconds.

export interface VoiceRule {
  max: number; // simultaneous voices
  gap: number; // min seconds between starts
}

export class VoiceLimiter {
  private ends = new Map<string, Float64Array>(); // per type: when each voice slot frees
  private last = new Map<string, number>();

  constructor(private rules: Record<string, VoiceRule>, private fallback: VoiceRule) {}

  slots(type: string): number {
    return (this.rules[type] ?? this.fallback).max;
  }

  /** Try to start a sound of `type` at `now` lasting `dur`. Returns the voice slot (0..max-1) or -1 when it is dropped.
   *  density (0..1): 1 = full; less thins it out (longer gap, fewer voices; 이펙트 줄이기). */
  take(type: string, now: number, dur: number, density = 1): number {
    const r = this.rules[type] ?? this.fallback;
    let ends = this.ends.get(type);
    if (!ends) this.ends.set(type, (ends = new Float64Array(r.max)));
    if (now - (this.last.get(type) ?? -1e9) < r.gap / density) return -1;
    const cap = Math.max(1, Math.round(r.max * density));
    let live = 0;
    let free = -1;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] > now) live++;
      else if (free < 0) free = i;
    }
    if (free < 0 || live >= cap) return -1;
    ends[free] = now + dur;
    this.last.set(type, now);
    return free;
  }
}
