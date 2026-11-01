// Client-only display preferences, kept in localStorage (blocked storage just means defaults).

const KEY = 'samguk-prefs';

interface Prefs {
  generalNames: boolean; // name labels under generals
  reduceFx: boolean; // 효과 줄이기: half particles, no screen shake / flash
  reduceFlash: boolean; // 화면 번쩍임 줄이기 (default on): no screen-wide flash / shake at all (src/game/screenfx.ts)
  specChat: boolean; // players: show the spectators' chat
  sfx: number; // volume 0-100
  music: number;
  sfxMute: boolean;
  musicMute: boolean;
  chatOpen: boolean; // in-game chat panel expanded
  infoOpen: boolean; // in-game info card (wave / events) expanded
  waveOpen: boolean; // ... the wave lines in full (default: one compact line, tap to expand)
  meterOpen: boolean; // team damage meter expanded
  meterAll: boolean; // meter tab: whole game (else this round)
  lobbyShuffle: boolean; // lobby music player: shuffle
  lobbyCat: string; // ... the category it plays (src/game/music.ts MUSIC_CATEGORIES; default 로비)
  lobbyTrack: string; // ... the last track picked in it ('' = none)
  reveal: boolean; // 장수 등장 연출 (src/game/announce.ts)
  revealShort: boolean; // ... 짧게
}

function load(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { generalNames: v.generalNames ?? true, reduceFx: v.reduceFx ?? false, reduceFlash: v.reduceFlash ?? true, specChat: v.specChat ?? true, sfx: v.sfx ?? 60, music: v.music ?? 45, sfxMute: v.sfxMute ?? false, musicMute: v.musicMute ?? false, chatOpen: v.chatOpen ?? true, infoOpen: v.infoOpen ?? true, waveOpen: v.waveOpen ?? false, meterOpen: v.meterOpen ?? true, meterAll: v.meterAll ?? false, lobbyShuffle: v.lobbyShuffle ?? true, lobbyCat: v.lobbyCat ?? 'lobby', lobbyTrack: v.lobbyTrack ?? '', reveal: v.reveal ?? true, revealShort: v.revealShort ?? false };
  } catch {
    return { generalNames: true, reduceFx: false, reduceFlash: true, specChat: true, sfx: 60, music: 45, sfxMute: false, musicMute: false, chatOpen: true, infoOpen: true, waveOpen: false, meterOpen: true, meterAll: false, lobbyShuffle: true, lobbyCat: 'lobby', lobbyTrack: '', reveal: true, revealShort: false };
  }
}

export const prefs = load();

export function savePrefs() {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* storage blocked */
  }
}
