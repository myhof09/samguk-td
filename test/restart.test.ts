// A client in a game whose room comes back without the game (the room restarted: a deploy) ends the game instead of
// waiting for turns forever; a normal room status during the game changes nothing.
import { describe, expect, it } from 'vitest';
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';

function session() {
  const c = new Client(0);
  const ended: string[] = [];
  const s = new Session(c, { server: 'ws://127.0.0.1:9', nick: 't', pid: 'p1' } as never, { onEnded: (_w: boolean, _r: number, why: string) => ended.push(why) } as never);
  s.leave(); // no real connection needed
  c.netStarted = true;
  const lobby = (started: boolean) => (s as unknown as { onMessage: (m: unknown) => void }).onMessage({ t: 'lobby', code: 'MAIN', host: 'p1', started, players: [], spectators: 0, priorityUntil: 0, priority: [], surrender: [] });
  return { c, ended, lobby };
}

describe('room restarted under a running game', () => {
  it('a status without a game ends it (reason restart)', () => {
    const { c, ended, lobby } = session();
    lobby(false);
    expect(c.netStarted).toBe(false);
    expect(ended).toEqual(['restart']);
  });

  it('a normal status during the game changes nothing', () => {
    const { c, ended, lobby } = session();
    lobby(true);
    expect(c.netStarted).toBe(true);
    expect(ended).toEqual([]);
  });
});
