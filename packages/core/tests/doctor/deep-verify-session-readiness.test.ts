import { describe, it, expect, afterEach } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MOCK_VERIFIER_CAPABILITY, type CadenceConfig } from '@thomas-powers-jr/cadence-types';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { checkVerificationReadiness } from '../../src/doctor/run.js';
import { loadConfig, writeConfig } from '../../src/config/loader.js';

// Phase 381: `verification-readiness` warns ahead of time when deep-verify's
// host-cli binary is claude-family and doctor runs inside a Claude Code
// session (CLAUDECODE=1) — the self-invocation guard would force every
// deep-verify review started from there to mock (or refuse).

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

const present = (): boolean => true;

async function hostCliDeepVerifyRepo(
  extra: (cfg: CadenceConfig) => Partial<CadenceConfig> = () => ({}),
): Promise<string> {
  active = await tempRepo({ initialized: true });
  const cfg = await loadConfig(active.root);
  await writeConfig(active.root, {
    ...cfg,
    verifier: { ...cfg.verifier, provider: 'host-cli' },
    ...extra(cfg),
  });
  return active.root;
}

describe('checkVerificationReadiness: deep-verify session block (phase 381)', () => {
  it('381-01/AC-1: a claude binary inside a Claude Code session warns', async () => {
    const root = await hostCliDeepVerifyRepo();
    const c = await checkVerificationReadiness(root, { CLAUDECODE: '1' }, present);
    expect(c.name).toBe('verification-readiness');
    expect(c.severity).toBe('warning');
    expect(c.detail).toContain('inside a Claude Code session (CLAUDECODE=1)');
    expect(c.detail).toContain('will fall back to mock');
    expect(c.detail).toContain(MOCK_VERIFIER_CAPABILITY.message);
    // No other seam is downgraded, so no credential remediation is added.
    expect(c.remediation).not.toContain('credentials');
  });

  it('381-01/AC-2: a codex binary, or no Claude Code session, does not warn', async () => {
    const root = await hostCliDeepVerifyRepo();
    const codex = await checkVerificationReadiness(
      root,
      { CLAUDECODE: '1', CADENCE_HOST_CLI_BIN: 'codex' },
      present,
    );
    const outside = await checkVerificationReadiness(root, {}, present);
    expect(codex.severity).toBe('ok');
    expect(outside.severity).toBe('ok');
    expect(codex.detail).not.toContain('inside a Claude Code session');
    expect(outside.detail).not.toContain('inside a Claude Code session');
  });

  it('381-01/AC-3: the binary is read from the project .env', async () => {
    const root = await hostCliDeepVerifyRepo();
    await writeFile(join(root, '.env'), 'CADENCE_HOST_CLI_BIN=codex\n', 'utf8');
    const codex = await checkVerificationReadiness(root, { CLAUDECODE: '1' }, present);
    await writeFile(join(root, '.env'), 'CADENCE_HOST_CLI_BIN=claude\n', 'utf8');
    const claude = await checkVerificationReadiness(root, { CLAUDECODE: '1' }, present);
    expect(codex.severity).toBe('ok');
    expect(claude.severity).toBe('warning');
    // The .env-claude run hits the session warning itself (codex→ok above is the .env proof).
    expect(claude.detail).toContain('inside a Claude Code session (CLAUDECODE=1)');
  });

  it('381-01/AC-4: refuse mode says the review will refuse', async () => {
    const root = await hostCliDeepVerifyRepo((cfg) => ({
      verification: { ...cfg.verification, fallback: 'refuse' },
    }));
    const c = await checkVerificationReadiness(root, { CLAUDECODE: '1' }, present);
    // The session-block warning itself (not the missing-binary one) carries
    // the refuse wording.
    expect(c.severity).toBe('warning');
    expect(c.detail).toContain('started from here will refuse (verification.fallback is "refuse")');
    expect(c.detail).not.toContain('will fall back to mock');
  });

  it('381-01/AC-5: credential-downgraded seams keep their name and remediation', async () => {
    const root = await hostCliDeepVerifyRepo((cfg) => ({
      specReview: { ...cfg.specReview, provider: 'anthropic' },
    }));
    const c = await checkVerificationReadiness(root, { CLAUDECODE: '1' }, present);
    expect(c.detail).toContain('inside a Claude Code session (CLAUDECODE=1)');
    expect(c.detail).toContain('specReview');
    expect(c.detail).toContain('does not supply ANTHROPIC_API_KEY');
    expect(c.remediation).toContain('credentials');
  });
});
