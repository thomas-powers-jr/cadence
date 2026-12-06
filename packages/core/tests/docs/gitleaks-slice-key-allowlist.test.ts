import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The secret-scan allowlist for the phase 364 slice key. Since phase 364, a
// draft's `openDrafts` entry carries `"key": "<randomUUID>"`, and a committed
// `cadence state save` snapshot of a keyed slice tripped gitleaks' default
// `generic-api-key` rule (PR #641). The key is a slice identity, not a
// credential. `.gitleaks.toml` must keep every default rule and allowlist
// only that exact line shape.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');

/** The single-quoted TOML literal strings (''' … ''') under `regexes`. */
function allowlistRegexes(toml: string): RegExp[] {
  const block = /regexes\s*=\s*\[([\s\S]*?)^\]/m.exec(toml)?.[1] ?? '';
  return [...block.matchAll(/'''([\s\S]*?)'''/g)].map((m) => new RegExp(m[1] ?? ''));
}

describe('.gitleaks.toml: the slice-key allowlist', () => {
  const toml = read('.gitleaks.toml');

  it('extends gitleaks\' default rules rather than replacing them', () => {
    expect(toml).toMatch(/^\[extend\]\s*$/m);
    expect(toml).toMatch(/^useDefault\s*=\s*true\s*$/m);
    expect(toml).not.toMatch(/^\[\[rules\]\]/m);
  });

  it('allowlists by whole line, with exactly one regex', () => {
    // gitleaks 8.24.3 (pinned in CI) ignores the [[allowlists]] array form.
    expect(toml).toMatch(/^\[allowlist\]\s*$/m);
    expect(toml).not.toMatch(/^\[\[allowlists\]\]/m);
    expect(toml).toMatch(/^regexTarget\s*=\s*"line"\s*$/m);
    expect(allowlistRegexes(toml)).toHaveLength(1);
  });

  // Fixture lines are assembled at runtime so this file holds no
  // credential-shaped literal for the secret scan to flag.
  const UUID = ['3f2b9c1e', '8d4a', '4b7f', '9e2c', '1a5d6f7b8c9d'].join('-');
  const prop = (field: string, value: string, tail = ''): string => `        "${field}": "${value}"${tail}`;

  it('matches the slice-key line as `cadence state save` writes it', () => {
    const [re] = allowlistRegexes(toml);
    expect(re?.test(prop('key', UUID))).toBe(true);
    expect(re?.test(prop('key', UUID, ','))).toBe(true);
  });

  it('does not match a non-UUID value, extra content, or another field name', () => {
    const [re] = allowlistRegexes(toml);
    expect(re?.test(prop('key', 'not-a-uuid-just-some-other-value'))).toBe(false);
    expect(re?.test(prop('key', UUID, `, "token": "${'ab'.repeat(11)}"`))).toBe(false);
    expect(re?.test(prop('apiKey', UUID))).toBe(false);
    expect(re?.test(prop('key', UUID.toUpperCase()))).toBe(false);
  });

  it('matches the key line of the snapshot-shaped fixture the secret scan checks', () => {
    const [re] = allowlistRegexes(toml);
    const lines = read('packages/core/tests/fixtures/gitleaks/keyed-snapshot.json').split('\n');
    const keyLines = lines.filter((l) => l.includes('"key"'));
    expect(keyLines).toHaveLength(1);
    expect(re?.test(keyLines[0] ?? '')).toBe(true);
  });

  it('is recorded in docs/security/audit-exceptions.md', () => {
    const doc = read('docs/security/audit-exceptions.md');
    expect(doc).toContain('## Secret-scan allowlist');
    expect(doc).toContain('.gitleaks.toml');
  });
});
