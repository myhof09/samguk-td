// Tooltip skill line per general name, from config/generalText.ts (built from the balance numbers).

import { GENERALS } from '../../config/balance';
import { GENERAL_TEXT } from '../../config/generalText';

export const GENERAL_INFO: Record<string, { id: string; skill: string }> = Object.fromEntries(
  Object.values(GENERALS)
    .flat()
    .map((g) => [g.name, { id: g.id, skill: GENERAL_TEXT[g.id].ko }]),
);
