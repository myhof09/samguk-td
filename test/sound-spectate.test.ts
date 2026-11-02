// Spectating: the music follows the watched sim like a player's (a spectator's playback buffer is live, not a
// fast-forward); while catching up the music stays as it is (no restarts), then the right track starts once.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const scenes: string[] = [];
vi.mock('../src/game/music', () => ({
  music: { setScene: (s: string) => scenes.push(s), preload: () => {}, prefetchList: () => {}, peekNext: (s: string) => s, stinger: async () => {} },
}));
vi.mock('../src/game/audio', () => ({ audio: { play: vi.fn() } }));

import { createSim } from '../src/sim';
import { SoundDirector } from '../src/game/sound';
import { audio } from '../src/game/audio';
import type { Client } from '../src/game/client';

const watch = (round: number, catchingUp: boolean, behind = 120) => {
  const sim = createSim(1);
  sim.round = round;
  sim.phase = 'running';
  return { sim, team: 0, catchingUp, behind, spectating: true } as unknown as Client;
};

beforeEach(() => {
  scenes.length = 0;
  vi.mocked(audio.play).mockClear();
});

describe('spectator sound', () => {
  it('inside its playback buffer (behind on purpose): music and effects as for a player', () => {
    const d = new SoundDirector(watch(95, false));
    d.update(false);
    expect(scenes.at(-1)).toBe('shanhai');
    d.event({ e: 'leak' } as never);
    expect(audio.play).toHaveBeenCalledWith('castle_hit');
    const c = watch(100, false);
    new SoundDirector(c).update(false);
    expect(scenes.at(-1)).toBe('chiyou');
  });

  it('catching up: no scene changes and no effects; the right track once caught up', () => {
    const c = watch(40, true, 5000) as unknown as { sim: { round: number }; catchingUp: boolean };
    const d = new SoundDirector(c as unknown as Client);
    for (let r = 40; r < 85; r++) {
      c.sim.round = r;
      d.update(false);
    }
    d.event({ e: 'leak' } as never);
    expect(scenes).toEqual([]);
    expect(audio.play).not.toHaveBeenCalled();
    c.catchingUp = false;
    c.sim.round = 85;
    d.update(false);
    expect(scenes).toEqual(['wukong']);
  });
});
