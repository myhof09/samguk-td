import { t, tt } from '../i18n';
// Team names and color classes (2-player: 홍군 / 청군; the 4-player map also 황군 / 녹군).
export const TEAM_NAME = [t('홍군'), t('청군'), t('황군'), t('녹군')];
/** 'A팀' / 'B팀' on the 2-player map (as before), the team name on the 4-player map. */
export const teamLabel = (t: number, four: boolean) => (four ? TEAM_NAME[t] : tt`${t ? 'B' : 'A'}팀`);
/** CSS class of a team's color: teamA (gold, 홍군), teamB (blue, 청군), teamC (yellow, 황군), teamD (green, 녹군). */
export const teamCls = (t: number) => `team${'ABCD'[t] ?? 'A'}`;
