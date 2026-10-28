// Build ids (src/net/version.ts): `<commit>-<yyyymmddhhmm>`; a room / the lobby restarts onto a later deploy's code.
import { describe, expect, it } from 'vitest';
import { buildTime, isNewerBuild } from '../src/net/version';

describe('build ids', () => {
  it('the deploy time orders builds; dev / unknown ids never trigger a restart', () => {
    expect(buildTime('5994038-202610281430')).toBe(202610281430);
    expect(buildTime('dev')).toBe(0);
    expect(isNewerBuild('aaaaaaa-202610281431', '5994038-202610281430')).toBe(true);
    expect(isNewerBuild('5994038-202610281430', '5994038-202610281430')).toBe(false);
    expect(isNewerBuild('5994038-202610281425', '5994038-202610281430')).toBe(false); // an older client: told to reload
    expect(isNewerBuild('aaaaaaa-202610281431', 'dev')).toBe(false); // local room server: never
    expect(isNewerBuild('dev', '5994038-202610281430')).toBe(false);
    expect(isNewerBuild('', '5994038-202610281430')).toBe(false);
  });
});
