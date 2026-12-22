/** @jest-environment node */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Every colour token in globals.css (`--muted`, `--primary`, …) already holds a
// complete colour, so wrapping one in `oklch(var(--x) / a)` nests
// `oklch(oklch(...))` — invalid CSS that the browser drops silently. Skeletons,
// flattened gradient buttons and scrollbars then render transparent (#622).
// Alpha on a token colour is `color-mix(in oklab, var(--x) N%, transparent)`.
describe('globals.css colour tokens', () => {
  const css = readFileSync(join(__dirname, '../../../app/globals.css'), 'utf8');

  it('never wraps a token in oklch()', () => {
    const offenders = css
      .split('\n')
      .map((line, i) => ({ line: line.trim(), no: i + 1 }))
      .filter(({ line }) => /oklch\(\s*var\(--/.test(line))
      .map(({ line, no }) => `${no}: ${line}`);
    expect(offenders).toEqual([]);
  });

  // The Registry palette (DESIGN.md, 2026-12) is the source of truth. It is
  // written into the --pwr-* token layer, and the editorial names stay aliases,
  // so the existing utilities keep working.
  const PWR_TOKENS: Record<string, string> = {
    '--pwr-red': '#2E5A4B',
    '--pwr-red-deep': '#234638',
    '--pwr-sand': '#E7EEEA',
    '--pwr-gold': '#A8874A',
    '--pwr-black': '#18181B',
    '--pwr-grey': '#52525B',
    '--pwr-paper': '#FFFFFF',
    '--pwr-panel': '#F1F1F3',
    '--pwr-line': '#E4E4E7',
    '--pwr-line-strong': '#C8C8CE',
  };

  const ALIASES: Record<string, string> = {
    '--parchment': '--pwr-page',
    '--parchment-deep': '--pwr-panel',
    '--ink': '--pwr-black',
    '--ink-soft': '--pwr-grey',
    '--ink-muted': '--pwr-muted',
    '--rule': '--pwr-line',
    '--rule-strong': '--pwr-line-strong',
    '--oxblood': '--pwr-red',
    '--oxblood-deep': '--pwr-red-deep',
    '--gold': '--pwr-gold',
    '--gold-soft': '--pwr-sand',
    '--selection': '--pwr-red-soft',
  };

  const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')));

  it.each(Object.entries(PWR_TOKENS))('defines %s as %s in :root', (token, hex) => {
    const re = new RegExp(`${token}:\\s*${hex}\\s*;`, 'i');
    expect(rootBlock).toMatch(re);
  });

  it.each(Object.entries(ALIASES))('aliases %s to %s', (alias, target) => {
    const re = new RegExp(`${alias}:\\s*var\\(${target}\\)\\s*;`);
    expect(rootBlock).toMatch(re);
  });

  it.each(Object.keys(PWR_TOKENS).map((t) => t.replace('--', '--color-')))(
    'exposes %s through @theme inline',
    (themeVar) => {
      expect(css).toMatch(new RegExp(`${themeVar}:\\s*var\\(${themeVar.replace('--color-', '--')}\\)\\s*;`));
    },
  );

  it('keeps every neutral surface free of warm or yellow tint', () => {
    for (const token of ['--pwr-page', '--pwr-panel', '--pwr-line', '--pwr-line-strong']) {
      const hex = rootBlock.match(new RegExp(`${token}:\\s*#([0-9A-Fa-f]{6})`))?.[1];
      expect(hex).toBeDefined();
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex!.slice(i, i + 2), 16));
      // Blue at least as high as red and green: grey or a hair cool, never cream.
      expect(b).toBeGreaterThanOrEqual(Math.max(r, g));
    }
  });

  it('routes display type through Newsreader, for page titles only', () => {
    expect(rootBlock).toMatch(/--font-display:\s*var\(--font-newsreader\),\s*"Iowan Old Style",\s*Georgia,\s*serif;/);
    expect(rootBlock).toMatch(/--font-serif:\s*var\(--font-display\);/);
    expect(css).not.toMatch(/tenor-sans/i);
  });

  it('keeps display emphasis upright and uncoloured', () => {
    const emRule = css.slice(css.indexOf('.editorial-display em'), css.indexOf('}', css.indexOf('.editorial-display em')));
    expect(emRule).toMatch(/font-style:\s*normal;/);
    expect(emRule).toMatch(/color:\s*inherit;/);
  });

  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    expect(start).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf('}', start));
  };

  it('eyebrows are sentence case, sans and untracked', () => {
    const eyebrow = rule('.editorial-eyebrow');
    expect(eyebrow).toMatch(/font-family:\s*var\(--font-sans\);/);
    expect(eyebrow).toMatch(/text-transform:\s*none;/);
    expect(eyebrow).toMatch(/letter-spacing:\s*0;/);
  });

  it('cards are rounded hairline panels without a coloured top rule', () => {
    const card = rule('.editorial-card');
    expect(card).toMatch(/border:\s*1px solid var\(--pwr-line\);/);
    expect(card).toMatch(/border-radius:\s*var\(--radius\);/);
    expect(card).not.toMatch(/border-top/);
  });

  it('primary button is the accent, secondary is a hairline outline; both press instead of lifting', () => {
    expect(rule('.editorial-button-primary')).toMatch(/background:\s*var\(--pwr-red\);/);
    expect(rule('.editorial-button-primary:hover')).toMatch(/background:\s*var\(--pwr-red-deep\);/);
    expect(rule('.editorial-button-primary:hover')).not.toMatch(/translate/);
    expect(rule('.editorial-button-secondary')).toMatch(/border:\s*1px solid var\(--pwr-line-strong\);/);
    expect(css).toMatch(/\.editorial-button-secondary:active\s*\{\s*transform:\s*scale\(0\.98\);/);
  });

  it('danger colours are a single toned red', () => {
    expect(rootBlock).toMatch(/--destructive:\s*#B3261E;/i);
    expect(rootBlock).toMatch(/--error:\s*#B3261E;/i);
  });

  it('brass has a text-safe token and the Tailwind utility maps to it', () => {
    expect(rootBlock).toMatch(/--pwr-gold-text:\s*#765C26;/i);
    expect(css).toMatch(/--color-gold-text:\s*var\(--gold-text\);/);
  });

  it('paper grain and noise overlays are gone', () => {
    expect(css).not.toMatch(/feTurbulence/);
    expect(rule('.editorial-paper')).not.toMatch(/radial-gradient/);
    expect(css).not.toMatch(/\.editorial-paper::before/);
  });

  it('DESIGN.md Registry token table matches :root', () => {
    const md = readFileSync(join(__dirname, '../../../../docs/reference/DESIGN.md'), 'utf8');
    const registry = md.slice(md.indexOf('## Tokens'), md.indexOf('## Rules'));
    const hexes = [...registry.matchAll(/`(#[0-9A-Fa-f]{6})`/g)].map(([, hex]) => hex);
    expect(hexes.length).toBeGreaterThanOrEqual(12);
    for (const hex of hexes) {
      expect(rootBlock).toMatch(new RegExp(`:\\s*${hex}\\s*;`, 'i'));
    }
  });
});
