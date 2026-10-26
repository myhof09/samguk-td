// Client-only display preferences, kept in localStorage (blocked storage just means defaults).

const KEY = 'samguk-prefs';

interface Prefs {
  generalNames: boolean; // name labels under generals
  reduceFx: boolean; // 효과 줄이기: half particles, no screen shake / flash
  specChat: boolean; // players: show the spectators' chat
}

function load(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { generalNames: v.generalNames ?? true, reduceFx: v.reduceFx ?? false, specChat: v.specChat ?? true };
  } catch {
    return { generalNames: true, reduceFx: false, specChat: true };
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
