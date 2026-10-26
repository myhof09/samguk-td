// Client-only display preferences, kept in localStorage (blocked storage just means defaults).

const KEY = 'samguk-prefs';

interface Prefs {
  generalNames: boolean; // name labels under generals
  reduceFx: boolean; // 효과 줄이기: half particles, no screen shake / flash
  specChat: boolean; // players: show the spectators' chat
  sfx: number; // volume 0-100 (no sound yet: kept for later)
  music: number;
  chatOpen: boolean; // in-game chat panel expanded
  infoOpen: boolean; // in-game info card (wave / events) expanded
}

function load(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { generalNames: v.generalNames ?? true, reduceFx: v.reduceFx ?? false, specChat: v.specChat ?? true, sfx: v.sfx ?? 70, music: v.music ?? 50, chatOpen: v.chatOpen ?? true, infoOpen: v.infoOpen ?? true };
  } catch {
    return { generalNames: true, reduceFx: false, specChat: true, sfx: 70, music: 50, chatOpen: true, infoOpen: true };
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
