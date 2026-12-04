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
