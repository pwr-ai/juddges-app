/** @jest-environment node */

/**
 * Guard against Playwright assertions that cannot fail (#575).
 *
 * - AC-1: no `expect(... || true)` anywhere in the e2e suites.
 * - AC-2: no `page.route` mocks for schema sub-routes the app never calls
 *   (`/api/schemas/<id>/{test,extract,bulk-extract}`, `/api/schemas/generate`).
 * - AC-3: no `expect(` inside `if (await x.isVisible(...).catch(() => false)) {`
 *   blocks; auth/authentication-flow.spec.ts must be at 0, the rest is a
 *   per-file ratchet that may only shrink.
 * - AC-4: AuthPage.passwordInput must not use the ambiguous /password/i label.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '../..');
const E2E_DIRS = ['tests/e2e', 'tests/route-contract-e2e'];

/** Remove // and block comments, leaving string/template/regex-free literals intact. */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
    } else if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += c;
      i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\') {
          out += src[i++];
        }
        out += src[i++];
      }
      out += q;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Index just past the `)` matching the `(` at `open`. */
function matchParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i + 1;
  }
  return s.length;
}

export function countOrTrueAssertions(src: string): number {
  const s = stripComments(src);
  let count = 0;
  const re = /\bexpect\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const end = matchParen(s, m.index + m[0].length - 1);
    if (/\|\|\s*true\b/.test(s.slice(m.index, end))) count++;
  }
  return count;
}

export function countDeadSchemaRouteMocks(src: string): number {
  const s = stripComments(src);
  const re =
    /\.route\(\s*(['"`])[^'"`]*\/api\/schemas\/(?:generate\b|[^/'"`]+\/(?:test|extract|bulk-extract)\b)/g;
  return (s.match(re) ?? []).length;
}

export function countGuardedExpects(src: string): number {
  const s = stripComments(src);
  const guard = /if\s*\(\s*await\s+[^;{]*?\.isVisible\([^)]*\)\s*\.catch\(\s*\(\)\s*=>\s*false\s*\)\s*\)\s*\{/g;
  const positions = new Set<number>();
  let m: RegExpExecArray | null;
  while ((m = guard.exec(s))) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < s.length && depth > 0; i++) {
      if (s[i] === '{') depth++;
      else if (s[i] === '}') depth--;
    }
    const body = s.slice(start, i);
    const ex = /\bexpect\s*\(/g;
    let e: RegExpExecArray | null;
    while ((e = ex.exec(body))) positions.add(start + e.index);
  }
  return positions.size;
}

/**
 * AC-5: `expect()` over a boolean probe. A variable initialised from
 * `...catch(() => false)` (a 1-3s `isVisible` timeout, a swallowed error) is a
 * flaky text probe, and `expect(a || b)` over it tolerates both outcomes.
 * Counts `expect(` calls whose argument mentions such a variable.
 */
export function countProbeExpects(src: string): number {
  const s = stripComments(src);
  const probes = new Set<string>();
  const decl = /\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;]*?\.catch\(\s*\(\)\s*=>\s*false\s*\))\s*;/g;
  let d: RegExpExecArray | null;
  while ((d = decl.exec(s))) probes.add(d[1]);
  if (probes.size === 0) return 0;
  let count = 0;
  const re = /\bexpect\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const end = matchParen(s, m.index + m[0].length - 1);
    const arg = s.slice(m.index + m[0].length, end - 1);
    if ([...probes].some((p) => new RegExp(`(?<![\\w$.])${p.replace(/\$/g, '\\$')}(?![\\w$])`).test(arg))) count++;
  }
  return count;
}

/**
 * Probe expects per file. Files fixed for #575 are absent (must be 0); the
 * rest may only shrink.
 */
const PROBE_EXPECT_BASELINE: Record<string, number> = {
  'e2e/chat/chat.spec.ts': 8,
  'e2e/chat/complete-chat-flow.spec.ts': 4,
  'e2e/documents/documents.spec.ts': 11,
  'e2e/search/complete-search-flow.spec.ts': 4,
  'e2e/search/search.spec.ts': 5,
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === 'node_modules' || name.startsWith('.')) continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.ts$/.test(name)) out.push(full);
  }
  return out;
}

const FILES = E2E_DIRS.flatMap((d) => walk(join(ROOT, d)));
const rel = (f: string) => relative(join(ROOT, 'tests'), f);

/**
 * Ratchet: guarded expects per file as of #575. Only ever lower a number, and
 * delete the entry at 0. auth/authentication-flow.spec.ts must NOT be listed.
 */
const GUARDED_EXPECT_BASELINE: Record<string, number> = {
  'e2e/auth/advanced-auth-scenarios.spec.ts': 6,
  'e2e/chat/advanced-chat-scenarios.spec.ts': 7,
  'e2e/chat/chat.spec.ts': 5,
  'e2e/chat/complete-chat-flow.spec.ts': 4,
  'e2e/documents/document-management-flow.spec.ts': 7,
  'e2e/documents/document-view-flow.spec.ts': 6,
  'e2e/documents/documents.spec.ts': 3,
  'e2e/edge-cases/error-handling.spec.ts': 17,
  'e2e/performance/performance-tests.spec.ts': 2,
  'e2e/search/advanced-search-scenarios.spec.ts': 4,
  'e2e/search/complete-search-flow.spec.ts': 2,
  'e2e/search/search.spec.ts': 4,
  'e2e/visual/visual-regression.spec.ts': 4,
};

describe('detectors (fixtures)', () => {
  it('counts an || true assertion', () => {
    expect(countOrTrueAssertions('expect(a || b || true).toBeTruthy();')).toBe(1);
  });
  it('ignores || true in a comment', () => {
    expect(countOrTrueAssertions('// expect(a || true).toBeTruthy()\nexpect(a).toBe(1);')).toBe(0);
  });
  it('counts a guarded expect once, even when guards nest', () => {
    const src = `if (await a.isVisible({ timeout: 1 }).catch(() => false)) {
      if (await b.isVisible().catch(() => false)) {
        await expect(b).toBeVisible();
      }
    }`;
    expect(countGuardedExpects(src)).toBe(1);
  });
  it('does not count an expect outside the guard or in a comment', () => {
    const src = `// if (await a.isVisible().catch(() => false)) { expect(1) }
    if (await a.isVisible().catch(() => false)) {
      await a.click();
    }
    await expect(a).toBeVisible();`;
    expect(countGuardedExpects(src)).toBe(0);
  });
  it('flags dead schema routes only', () => {
    expect(countDeadSchemaRouteMocks("await page.route('**/api/schemas/x/extract', h);")).toBe(1);
    expect(countDeadSchemaRouteMocks("await page.route('**/api/schemas/generate', h);")).toBe(1);
    expect(countDeadSchemaRouteMocks("await page.route('**/api/schemas/schema-1', h);")).toBe(0);
    expect(countDeadSchemaRouteMocks("await page.route('**/api/schemas', h);")).toBe(0);
  });
});

describe('e2e suites contain no inert assertions (#575)', () => {
  it('AC-1: no expect(... || true) in any e2e file', () => {
    const offenders = FILES.filter((f) => countOrTrueAssertions(readFileSync(f, 'utf8')) > 0).map(
      (f) => `${rel(f)} x${countOrTrueAssertions(readFileSync(f, 'utf8'))}`,
    );
    expect(offenders).toEqual([]);
  });

  it('AC-2: no page.route mocks for nonexistent schema sub-routes', () => {
    const offenders = FILES.filter((f) => countDeadSchemaRouteMocks(readFileSync(f, 'utf8')) > 0).map(rel);
    expect(offenders).toEqual([]);
  });

  it('AC-3: auth/authentication-flow.spec.ts has no guarded expects', () => {
    const f = join(ROOT, 'tests/e2e/auth/authentication-flow.spec.ts');
    expect(countGuardedExpects(readFileSync(f, 'utf8'))).toBe(0);
    expect(GUARDED_EXPECT_BASELINE).not.toHaveProperty(['e2e/auth/authentication-flow.spec.ts']);
  });

  it('AC-3: guarded expects per file equal the ratchet baseline (lower the baseline when cleaned)', () => {
    const actual: Record<string, number> = {};
    for (const f of FILES) {
      const n = countGuardedExpects(readFileSync(f, 'utf8'));
      if (n > 0) actual[rel(f)] = n;
    }
    expect(actual).toEqual(GUARDED_EXPECT_BASELINE);
  });

  it('AC-4: AuthPage.passwordInput does not use the ambiguous /password/i label', () => {
    const f = join(ROOT, 'tests/e2e/page-objects/AuthPage.ts');
    const src = stripComments(readFileSync(f, 'utf8'));
    expect(src).not.toMatch(/getByLabel\(\s*\/password\/i\s*\)/);
    expect(src).toMatch(/getByLabel\(\s*'Password'\s*,\s*\{\s*exact:\s*true\s*\}\s*\)/);
  });

  it('AC-2: the inert schema-extraction-flow spec and its page object are removed', () => {
    expect(existsSync(join(ROOT, 'tests/e2e/schemas/schema-extraction-flow.spec.ts'))).toBe(false);
    expect(existsSync(join(ROOT, 'tests/e2e/page-objects/SchemaPage.ts'))).toBe(false);
  });
});

describe('probe expect detector (fixtures)', () => {
  it('AC-5: counts expect over a catch(() => false) variable', () => {
    const src = `const ok = await a.isVisible({ timeout: 1000 }).catch(() => false);
    expect(ok).toBeTruthy();`;
    expect(countProbeExpects(src)).toBe(1);
  });
  it('AC-5: counts expect(a || b) when one operand is a probe', () => {
    const src = `const ok = await a.isVisible().catch(() => false);
    const redirected = page.url().includes('/x');
    expect(ok || redirected).toBeTruthy();`;
    expect(countProbeExpects(src)).toBe(1);
  });
  it('AC-5: ignores web-first expects and unrelated variables', () => {
    const src = `const ok = await a.isVisible().catch(() => false);
    const n = await b.count();
    await expect(b).toBeVisible();
    expect(n).toBeGreaterThan(0);`;
    expect(countProbeExpects(src)).toBe(0);
  });
});

describe('no expect over flaky boolean probes (#575 review)', () => {
  const FIXED = [
    'e2e/auth/advanced-auth-scenarios.spec.ts',
    'e2e/chat/advanced-chat-scenarios.spec.ts',
    'e2e/documents/document-management-flow.spec.ts',
    'e2e/documents/document-view-flow.spec.ts',
    'e2e/edge-cases/error-handling.spec.ts',
    'e2e/search/advanced-search-scenarios.spec.ts',
  ];

  it('AC-5: the 6 files that had `|| true` have no expect over a catch(() => false) probe', () => {
    const offenders = FIXED.map((r) => [r, countProbeExpects(readFileSync(join(ROOT, 'tests', r), 'utf8'))] as const)
      .filter(([, n]) => n > 0)
      .map(([r, n]) => `${r} x${n}`);
    expect(offenders).toEqual([]);
  });

  it('AC-5: probe expects elsewhere equal the ratchet baseline (lower it when cleaned)', () => {
    const actual: Record<string, number> = {};
    for (const f of FILES) {
      const n = countProbeExpects(readFileSync(f, 'utf8'));
      if (n > 0) actual[rel(f)] = n;
    }
    expect(actual).toEqual(PROBE_EXPECT_BASELINE);
  });

  it('AC-6: advanced-chat history check is deterministic (no urlChanged || hasHistory)', () => {
    const src = stripComments(readFileSync(join(ROOT, 'tests/e2e/chat/advanced-chat-scenarios.spec.ts'), 'utf8'));
    expect(src).not.toMatch(/urlChanged\s*\|\|\s*hasHistory/);
  });
});

/**
 * AC-7: `.or(<the button the test just clicked>)` makes a visibility
 * assertion tautological: the button is visible whatever the app did. Counts
 * `.or(page.getByRole('button', { name: /search/i }))` (and `/^search$/i`).
 */
export function countAlwaysVisibleOrFallbacks(src: string): number {
  const s = stripComments(src);
  const re = /\.or\(\s*page\.getByRole\(\s*'button'\s*,\s*\{\s*name:\s*\/\^?search\$?\/i\s*\}\s*\)\s*\)/g;
  return (s.match(re) ?? []).length;
}

/** Consecutive `await expect(...)` statements identical apart from `{ timeout }`. */
export function countDuplicateConsecutiveExpects(src: string): number {
  const lines = stripComments(src)
    .split('\n')
    .map((l) => l.trim().replace(/\{\s*timeout:\s*\d+\s*\}/g, ''))
    .filter((l) => l.startsWith('await expect('));
  return lines.filter((l, i) => i > 0 && l === lines[i - 1]).length;
}

describe('always-visible .or() tautology detector (fixtures)', () => {
  it('AC-7: counts .or(search button) in both name forms', () => {
    expect(countAlwaysVisibleOrFallbacks("x.or(page.getByRole('button', { name: /search/i }))")).toBe(1);
    expect(countAlwaysVisibleOrFallbacks("x.or(page.getByRole('button', { name: /^search$/i }))")).toBe(1);
  });
  it('AC-7: ignores other fallbacks and comments', () => {
    expect(countAlwaysVisibleOrFallbacks("x.or(searchInput)")).toBe(0);
    expect(countAlwaysVisibleOrFallbacks("// x.or(page.getByRole('button', { name: /search/i }))")).toBe(0);
  });
  it('AC-7: counts duplicate consecutive expects ignoring timeout', () => {
    const src = `await expect(a.first()).toBeVisible({ timeout: 10000 });
    await expect(a.first()).toBeVisible();`;
    expect(countDuplicateConsecutiveExpects(src)).toBe(1);
    expect(countDuplicateConsecutiveExpects('await expect(a).toBeVisible();\nawait expect(b).toBeVisible();')).toBe(0);
  });
});

describe('review findings on #575 specs', () => {
  const read = (r: string) => readFileSync(join(ROOT, 'tests', r), 'utf8');

  it('AC-7: error-handling.spec.ts has no .or(search button) tautology', () => {
    expect(countAlwaysVisibleOrFallbacks(read('e2e/edge-cases/error-handling.spec.ts'))).toBe(0);
  });

  it('AC-7: other e2e files do not add more .or(search button) fallbacks (ratchet)', () => {
    const actual: Record<string, number> = {};
    for (const f of FILES) {
      const n = countAlwaysVisibleOrFallbacks(readFileSync(f, 'utf8'));
      if (n > 0) actual[rel(f)] = n;
    }
    expect(actual).toEqual({
      'e2e/flows/primary-user-journey.spec.ts': 1,
      'e2e/search/search-flow.spec.ts': 2,
    });
  });

  it('AC-7: session-expiry test asserts a real outcome and has no duplicate expect', () => {
    const src = read('e2e/edge-cases/error-handling.spec.ts');
    expect(countDuplicateConsecutiveExpects(src)).toBe(0);
    const start = src.indexOf('application handles session expiration');
    const block = src.slice(start, src.indexOf("application handles rate limiting"));
    expect(block).toMatch(/toHaveURL\(\s*\/[^)]*auth/);
  });

  it('AC-8: authentication-flow.spec.ts has no expect over a probe (fully clean)', () => {
    expect(countProbeExpects(read('e2e/auth/authentication-flow.spec.ts'))).toBe(0);
    expect(PROBE_EXPECT_BASELINE).not.toHaveProperty(['e2e/auth/authentication-flow.spec.ts']);
  });

  it('AC-8: authentication-flow.spec.ts keeps no 3s isVisible probes', () => {
    expect(stripComments(read('e2e/auth/authentication-flow.spec.ts'))).not.toMatch(/hasError\s*\|\|\s*hasErrorStyle|onLoginPage\s*\|\|\s*hasLoginForm/);
  });

  it('AC-9: error-handling has no vague /next|previous|page/i pagination assertion', () => {
    expect(stripComments(read('e2e/edge-cases/error-handling.spec.ts'))).not.toMatch(/next\|previous\|page/);
  });

  it('AC-9: advanced-chat has no unverified retry / pinned / document-context text assertions', () => {
    const src = stripComments(read('e2e/chat/advanced-chat-scenarios.spec.ts'));
    const expects = src.split('\n').filter((l) => /expect\(/.test(l)).join('\n');
    expect(expects).not.toMatch(/Success after retry/i);
    expect(expects).not.toMatch(/pinned/i);
    expect(expects).not.toMatch(/Based on the document you provided/i);
  });
});
