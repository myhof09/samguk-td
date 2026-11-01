// Nickname rules of the global edition (pure; the Worker and the client use the same code): letters and digits of any
// script (Hangul, Latin, kana, Han ...), 2-12 characters, no control / zero-width / bidi characters, no abusive terms
// in English, 한국어, 中文 or 日本語, no look-alikes of staff names, no links. The web and ONE store editions keep their
// old rule (accounts.ts NICK_RE) - nothing here runs there.
import { GLOBAL } from '../edition';

/** Any-script nickname: letters, digits and "_" (counted in characters, not UTF-16 units). */
export const NICK_RE_ANY = /^[\p{L}\p{N}_]{2,12}$/u;

// invisible / direction-changing characters and the markup characters the old rule removed
// eslint-disable-next-line no-misleading-character-class
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f­؜᠎​-‏‪-‮⁠-⁯﻿<>&"]/gu;

/** Terms that may not appear in a nickname (compared after folding: lower case, width, look-alike digits, no separators). */
const BLOCKED = [
  // English
  'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'nigg', 'fagg', 'retard', 'rapist', 'nazi', 'hitler', 'porn', 'penis', 'vagina', 'asshole', 'killyourself',
  // 한국어
  '시발', '씨발', '씨바', '시바', '병신', '븅신', '개새끼', '지랄', '좆', '존나', '섹스', '창녀', '걸레', '느금', '니애미', '한남충', '김치녀', '일베', '자살', '강간', '야동',
  // 中文
  '傻逼', '傻屄', '操你', '肏', '他妈的', '妈的', '你妈', '去死', '强奸', '婊子', '贱人', '狗娘', '鸡巴', '日本鬼子', '支那', '黄片', '色情', '共匪', '台独',
  // 日本語
  '死ね', 'しね', '殺すぞ', 'ちんこ', 'ちんぽ', 'まんこ', 'おっぱい', 'きちがい', '気違い', 'キチガイ', 'レイプ', 'セックス', 'クソ', 'くそ野郎', 'ばか野郎', 'ガイジ', 'チョン',
  // staff / impersonation / links
  'admin', 'administrator', 'moderator', 'gamemaster', 'official', '운영자', '관리자', '운영진', '管理员', '管理員', '客服', '官方', '運営', '管理者', '公式', 'discord', 'telegram', 'kakao',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b' };

/** Lower case, full-width -> normal, look-alike digits / symbols -> letters, separators dropped, repeats folded. */
export function foldNick(nick: string): string {
  const s = nick.normalize('NFKC').toLowerCase();
  let out = '';
  for (const ch of s) {
    const c = LEET[ch] ?? ch;
    if (/[\p{L}\p{N}]/u.test(c)) out += c;
  }
  return out.replace(/(.)\1{2,}/gu, '$1$1');
}

const FOLDED = BLOCKED.map(foldNick);
const FOLDED_NO_DIGITS = FOLDED.map((t) => t.replace(/\d/g, ''));
const one = (s: string) => s.replace(/(.)\1+/gu, '$1'); // "fuuuck" -> "fuck"
const FOLDED_ONE = FOLDED.map(one).filter((t, i) => [...t].length >= 4 && [...FOLDED[i]].length >= 4); // (short terms only match as written)

/** Is this nickname (or a look-alike of it) on the list? */
export function nickBlocked(nick: string): boolean {
  if (/https?:|www\.|\.(com|net|org|kr|jp|cn|io|gg|me|xyz)|@/i.test(nick.normalize('NFKC'))) return true; // a link / address
  const f = foldNick(nick);
  if (!f) return false;
  const o = one(f);
  return FOLDED.some((t) => t && f.includes(t)) || FOLDED_NO_DIGITS.some((t) => t && f.replace(/\d/g, '').includes(t)) || FOLDED_ONE.some((t) => o.includes(t));
}

/** The message sign-up shows (a Korean key of the catalogs). */
export const NICK_BLOCKED_MSG = '사용할 수 없는 닉네임입니다';

/** A nickname from the wire: markup / invisible characters removed, at most 12 characters; the global edition also
 *  replaces a blocked or empty one with `fallback` (a guest name). */
export function cleanNick(raw: string, fallback: string): string {
  const s = [...raw.replace(INVISIBLE, '').trim()].slice(0, 12).join('').trim();
  if (!s) return fallback;
  if (GLOBAL && nickBlocked(s)) return fallback;
  return s;
}
