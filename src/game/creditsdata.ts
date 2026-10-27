// Credits from docs/credits.md (bundled as text): every markdown table with an Author and a License column is an
// in-game credit. CC-BY rows are required attributions; CC0 rows are listed as thanks. Pure (test/credits.test.ts).

export interface Credit {
  work: string;
  author: string;
  source: string; // URL without scheme as written in the doc (or empty)
  license: string;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** Work name: a Work / Name column, else the source page's last path segment. */
function workOf(row: Record<string, string>, source: string) {
  const w = row.work ?? row.name;
  if (w) return w;
  const slug = source.replace(/\/+$/, '').split('/').pop() ?? source;
  return slug.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export function parseCredits(md: string): { required: Credit[]; thanks: Credit[] } {
  const required: Credit[] = [];
  const thanks: Credit[] = [];
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith('|') || !/^\s*\|[\s|:-]+\|\s*$/.test(lines[i + 1])) continue;
    const head = cells(lines[i]).map((h) => h.toLowerCase().replace(/\s*\(.*\)$/, ''));
    const ai = head.indexOf('author');
    const li = head.indexOf('license');
    let j = i + 2;
    for (; j < lines.length && lines[j].trim().startsWith('|'); j++) {
      if (ai < 0 || li < 0) continue;
      const c = cells(lines[j]);
      const row: Record<string, string> = {};
      head.forEach((h, k) => (row[h] = c[k] ?? ''));
      const source = (row.source ?? '').split(' ')[0];
      const credit = { work: workOf(row, source), author: c[ai], source, license: c[li] };
      if (/CC-BY|OFL/i.test(credit.license)) required.push(credit); // OFL fonts: credited like CC-BY
      else if (/CC0/i.test(credit.license)) thanks.push(credit);
    }
    i = j - 1;
  }
  return { required, thanks };
}
