// Name labels on the map: the short form of a long general's name per language (the 전국 generals by their given name,
// as they are usually called; long English names by a unique short form), and the 이름 표시 setting.

import { lang, t, td } from '../i18n';
import { prefs, savePrefs, type NameMode } from './prefs';

// Korean name -> short form, per language (only names too long for a label; the rest show in full)
const SHORT: Record<string, Record<string, string>> = {
  ko: {
    '오다 노부나가': '노부나가', '우에스기 겐신': '겐신', '다케다 신겐': '신겐', '혼다 다다카쓰': '다다카쓰', '사나다 유키무라': '유키무라',
    '모리 모토나리': '모토나리', '도쿠가와 이에야스': '이에야스', '핫토리 한조': '한조', '야마가타 마사카게': '마사카게', '이이 나오마사': '나오마사',
    '사이카 마고이치': '마고이치', '시바타 가쓰이에': '가쓰이에', '야마모토 간스케': '간스케', 사명대사: '사명',
  },
  en: {
    제갈량: 'Zhuge', '오다 노부나가': 'Nobunaga', '우에스기 겐신': 'Kenshin', '다케다 신겐': 'Shingen', '혼다 다다카쓰': 'Tadakatsu',
    '사나다 유키무라': 'Yukimura', '모리 모토나리': 'Motonari', '도쿠가와 이에야스': 'Ieyasu', '핫토리 한조': 'Hanzo', '야마가타 마사카게': 'Masakage',
    '이이 나오마사': 'Naomasa', '사이카 마고이치': 'Magoichi', '시바타 가쓰이에': 'Katsuie', '야마모토 간스케': 'Kansuke', 사명대사: 'Samyeong',
    손상향: 'Shangxiang', 공손찬: 'Gongsun', 이순신: 'Sun-sin', 이성계: 'Seong-gye', 이억기: 'Eok-gi', 이장손: 'Jang-son', 김시민: 'Si-min',
    김덕령: 'Deok-ryeong', 정기룡: 'Gi-ryong', 류성룡: 'Seong-ryong', 곽재우: 'Gwak', 변이중: 'Byeon',
  },
  zh: {
    '오다 노부나가': '信长', '우에스기 겐신': '谦信', '다케다 신겐': '信玄', '혼다 다다카쓰': '忠胜', '사나다 유키무라': '幸村', '모리 모토나리': '元就',
    '도쿠가와 이에야스': '家康', '핫토리 한조': '半藏', '야마가타 마사카게': '昌景', '이이 나오마사': '直政', '사이카 마고이치': '孙一',
    '시바타 가쓰이에': '胜家', '야마모토 간스케': '勘助', 사명대사: '四溟',
  },
  ja: {
    '오다 노부나가': '信長', '우에스기 겐신': '謙信', '다케다 신겐': '信玄', '혼다 다다카쓰': '忠勝', '사나다 유키무라': '幸村', '모리 모토나리': '元就',
    '도쿠가와 이에야스': '家康', '핫토리 한조': '半蔵', '야마가타 마사카게': '昌景', '이이 나오마사': '直政', '사이카 마고이치': '孫一',
    '시바타 가쓰이에': '勝家', '야마모토 간스케': '勘助', 사명대사: '四溟',
  },
};

/** The label of a general on the map (Korean name in): the short form where there is one, else the name. */
export function shortName(name: string): string {
  return SHORT[lang]?.[name] ?? td(name);
}

/** The short-form tables (tests: every entry is a general and unique per language). */
export const SHORT_NAMES = SHORT;

/** 이름 표시: 항상 / 겹치면 숨김 / 선택할 때만. */
export function nameModeSelect(): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'langsel';
  const opts: [NameMode, string][] = [
    ['always', t('항상')],
    ['auto', t('겹치면 숨김')],
    ['select', t('선택할 때만')],
  ];
  for (const [v, label] of opts) sel.append(new Option(label, v, false, prefs.nameMode === v));
  sel.onchange = () => {
    prefs.nameMode = sel.value as NameMode;
    savePrefs();
  };
  return sel;
}
