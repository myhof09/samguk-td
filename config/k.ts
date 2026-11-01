// Korean templates in the config, tagged KT`...${x}`: returns the plain string (the simulation, the worker and the tests see
// no difference) and remembers which template made it, so the global edition can translate the finished text
// (src/i18n td(): the registry knows '간웅의 호령 (30초마다)' came from the template '간웅의 호령 ({0}초마다)' with [30]).
export const RENDERED = new Map<string, { key: string; vals: unknown[] }>();

export function KT(strs: TemplateStringsArray, ...v: unknown[]): string {
  let out = strs[0];
  let key = strs[0];
  for (let i = 1; i < strs.length; i++) {
    out += String(v[i - 1]) + strs[i];
    key += `{${i - 1}}${strs[i]}`;
  }
  if (!RENDERED.has(out)) RENDERED.set(out, { key, vals: v });
  return out;
}
