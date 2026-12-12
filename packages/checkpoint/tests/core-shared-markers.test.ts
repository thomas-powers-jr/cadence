import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// PACKAGE import, as an installed consumer resolves it (core's dist).
import {
  CHECKPOINT_MANAGED_BY as CORE_MANAGED_BY,
  CHECKPOINT_STATUSLINE_COMMAND_RE,
} from '@thomas-powers-jr/cadence-core';
import { CHECKPOINT_MANAGED_BY, isCheckpointManagedEntry } from '../src/install-hooks.js';

const SRC = join(__dirname, '..', 'src');
const installHooksSource = readFileSync(join(SRC, 'install-hooks.ts'), 'utf8');
const installSource = readFileSync(join(SRC, 'install.ts'), 'utf8');

/** The names a source file imports from core, across one or more import statements. */
function namesImportedFromCore(source: string): string[] {
  const names: string[] = [];
  const re = /import\s*\{([^}]*)\}\s*from\s*'@thomas-powers-jr\/cadence-core'/g;
  for (const m of source.matchAll(re)) {
    for (const part of (m[1] ?? '').split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0]?.trim();
      if (name) names.push(name);
    }
  }
  return names;
}

/** True when the source holds a regex literal (`/.../flags`) whose body mentions `statusline`. */
function hasStatuslineRegexLiteral(source: string): boolean {
  // A regex literal follows a line start, `=`, `(`, `,`, `:`, `[`, `!`, `&`,
  // `|`, `?`, `>` (an arrow body), `;`, `{`, `}` or `return`.
  return /(?:^|[=(,:[!&|?>;{}]|\breturn)\s*\/(?![/*])(?:\\.|[^/\n\\])*statusline(?:\\.|[^/\n\\])*\/[dgimsuyv]*/m.test(source);
}

describe('369-01 shared checkpoint markers live in core', () => {
  it('369-01/AC-8: checkpoint re-exports core\'s CHECKPOINT_MANAGED_BY and it is "cadence-checkpoint"', () => {
    expect(CHECKPOINT_MANAGED_BY).toBe('cadence-checkpoint');
    expect(CHECKPOINT_MANAGED_BY).toBe(CORE_MANAGED_BY);
    expect(CORE_MANAGED_BY).toBe('cadence-checkpoint');
  });

  it('369-01/AC-8: isCheckpointManagedEntry accepts an entry tagged with the shared marker', () => {
    expect(isCheckpointManagedEntry({ _managedBy: CHECKPOINT_MANAGED_BY })).toBe(true);
    expect(isCheckpointManagedEntry({ _managedBy: 'cadence' })).toBe(false);
  });

  it('369-01/AC-8: core statusline pattern matches a wrapped command and not a bare one', () => {
    expect(CHECKPOINT_STATUSLINE_COMMAND_RE.test("node '/a/bin/checkpoint.cjs' statusline -- bash s.sh")).toBe(true);
    expect(CHECKPOINT_STATUSLINE_COMMAND_RE.test('bash s.sh')).toBe(false);
  });

  it('369-01/AC-8: install-hooks.ts imports CHECKPOINT_MANAGED_BY from core and defines no literal', () => {
    expect(namesImportedFromCore(installHooksSource)).toContain('CHECKPOINT_MANAGED_BY');
    expect(installHooksSource).not.toMatch(/=\s*['"]cadence-checkpoint['"]/);
    expect(hasStatuslineRegexLiteral(installHooksSource)).toBe(false);
  });

  it('369-01/AC-8: install.ts imports CHECKPOINT_STATUSLINE_COMMAND_RE from core and defines no statusline regex', () => {
    expect(namesImportedFromCore(installSource)).toContain('CHECKPOINT_STATUSLINE_COMMAND_RE');
    expect(hasStatuslineRegexLiteral(installSource)).toBe(false);
    expect(installSource).not.toMatch(/=\s*['"]cadence-checkpoint['"]/);
  });

  it('369-01/AC-8: the source-text detectors flag the pre-369 definitions', () => {
    // Self-check: the exact lines this phase removed must trip the detectors,
    // so a re-added local copy fails the two tests above.
    expect(hasStatuslineRegexLiteral("const ALREADY_WRAPPED = /checkpoint(?:\\.cjs)?['\"]?\\s+statusline(?:\\s|$)/;")).toBe(
      true,
    );
    expect(hasStatuslineRegexLiteral('const wrapped = (c: string) => /checkpoint\\s+statusline/.test(c);')).toBe(true);
    expect("export const CHECKPOINT_MANAGED_BY = 'cadence-checkpoint';").toMatch(/=\s*['"]cadence-checkpoint['"]/);
  });
});
