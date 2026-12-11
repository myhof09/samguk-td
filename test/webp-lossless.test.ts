// The build's PNG -> WebP step (vite.config.ts webpAssets) is lossless: a sample of the game's PNGs (pixel-art sprites,
// soldiers, UI art, painted pictures) decodes back to exactly the same RGBA pixels.
import { readdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { webpLossless } from '../vite.config';

const pick = (dir: string, n: number) => readdirSync(dir).filter((f) => f.endsWith('.png')).slice(0, n).map((f) => `${dir}/${f}`);

it('PNG -> WebP is pixel-identical', async () => {
  const files = [...pick('art/sprites/generals', 4), ...pick('art/sprites/soldiers', 3), ...pick('art/ref/gpt-ui', 2), ...pick('art/events', 2)];
  expect(files.length).toBeGreaterThan(8);
  for (const f of files) {
    const png = readFileSync(f);
    const webp = await webpLossless(png);
    const a = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const b = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([b.info.width, b.info.height], f).toEqual([a.info.width, a.info.height]);
    expect(Buffer.compare(a.data, b.data), f).toBe(0);
  }
}, 120_000);
