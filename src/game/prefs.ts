// Client-only display preferences, kept in localStorage (blocked storage just means defaults).

const KEY = 'samguk-prefs';

function load(): { generalNames: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { generalNames?: boolean };
    return { generalNames: v.generalNames ?? true };
  } catch {
    return { generalNames: true };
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
