import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// packages/core/tests/docs → repo root is four levels up.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

/**
 * Phase 369 makes the checkpoint package the sixth published package
 * (D-CI, D-CK, D-CM) and adds one install page that explains what the
 * threshold measures (D-CL). These docs are hard-wrapped prose, so
 * whitespace is collapsed before each assertion: a phrase split across a
 * line break still matches.
 */
function readCollapsed(...segments: string[]): string {
  return readFileSync(join(ROOT, ...segments), 'utf8').replace(/\s+/g, ' ');
}

describe('checkpoint published docs (phase 369)', () => {
  it('369-01/AC-10: CLAUDE.md and the release-cut skill count six published packages and name the checkpoint package', () => {
    const manual = readCollapsed('CLAUDE.md');
    expect(manual).toContain('Six packages publish to npm');
    expect(manual).toContain('Seven packages, one engine');
    expect(manual).toContain('across all six published packages');
    expect(manual).not.toContain('Five packages publish');
    // A package-table row: a line that starts with the package name in backticks.
    const rawManual = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
    expect(rawManual).toMatch(/^\| `@thomas-powers-jr\/cadence-checkpoint` \| .+ \|$/m);

    const skill = readFileSync(join(ROOT, '.claude', 'skills', 'release-cut', 'SKILL.md'), 'utf8');
    const block = skill.slice(
      skill.indexOf('npm view @thomas-powers-jr/cadence-core version'),
      skill.indexOf('git ls-remote --tags origin'),
    );
    expect(block).toContain('npm view @thomas-powers-jr/cadence-core version');
    expect(block).toContain('npm view @thomas-powers-jr/cadence-types version');
    expect(block).toContain('npm view @thomas-powers-jr/cadence-host-claude-code version');
    expect(block).toContain('npm view @thomas-powers-jr/cadence-host-codex version');
    expect(block).toContain('npm view @thomas-powers-jr/cadence-host-toolkit version');
    expect(block).toContain('npm view @thomas-powers-jr/cadence-checkpoint version');
  });

  it('369-01/AC-11: the install page covers install, the opt-in and what the threshold measures, and is routed', () => {
    const page = readCollapsed('docs', 'checkpoint-install.md');
    expect(page).toContain('npm install -g @thomas-powers-jr/cadence-checkpoint');
    expect(page).toContain('cadence-checkpoint hooks-install --settings');
    expect(page).toContain('cadence-checkpoint statusline-install --settings');
    expect(page).toContain('opt-in');
    expect(page).toContain('auto-compact window');
    expect(page).toContain('2.1.336');
    expect(page).toContain('context window');
    expect(page).toContain('npx');

    const routes = readFileSync(join(ROOT, 'website', 'scripts', 'routes.mjs'), 'utf8');
    expect(routes).toContain("src: 'docs/checkpoint-install.md'");
  });

  it('369-01/AC-12: DESIGN.md records in one passage that default-on install is not yet', () => {
    const design = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
    // A passage is one blank-line-separated block, whitespace collapsed.
    const passages = design.split(/\r?\n\s*\r?\n/).map((p) => p.replace(/\s+/g, ' '));
    const match = passages.filter(
      (p) =>
        p.includes('cadence-checkpoint') &&
        p.includes('opt-in') &&
        p.includes('default-on') &&
        p.includes('a few weeks'),
    );
    expect(match.length).toBe(1);
  });
});
