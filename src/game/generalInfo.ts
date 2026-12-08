// Tooltip skill line per general name, from config/generalText.ts (built from the balance numbers).

import { GENERALS } from '../../config/balance';
import { GENERAL_TEXT } from '../../config/generalText';
import { MYTH_ONLY } from '../../config/mythic';
import { AUG_ONLY } from '../../config/augment';
import { td } from '../i18n';

export const GENERAL_INFO: Record<string, { id: string; skill: string }> = Object.fromEntries(
  Object.values(GENERALS)
    .flat()
    .map((g) => [g.name, { id: g.id, skill: td(GENERAL_TEXT[g.id].ko) }])
    .concat(MYTH_ONLY.map((g) => [g.name, { id: g.id, skill: '' }]))
    .concat(AUG_ONLY.map((g) => [g.name, { id: g.id, skill: '' }])), // (증강 개인 only: the field sprite's id)
);
