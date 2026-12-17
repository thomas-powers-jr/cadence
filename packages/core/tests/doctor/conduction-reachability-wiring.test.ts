import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import type { CadenceConfig } from '@thomas-powers-jr/cadence-types';
import { runDoctor } from '../../src/doctor/run.js';
import { loadConfig, writeConfig } from '../../src/config/loader.js';

// Phase 380 T2 — `runDoctor` resolves the host-cli binary (env, then the
// project `.env`, default `claude`) and hands it to the
// `conduction-reachability` check, so the session axis applies only when that
// binary is in the `claude` family.

let active: Fixture | null = null;
afterEach(async () => {
  vi.unstubAllEnvs();
  if (active) {
    await active.cleanup();
    active = null;
  }
});

const ENV = { nodeVersion: process.versions.node, platform: process.platform };

/** An initialized repo with `profile: 'strict'` and code-review on host-cli. */
async function strictHostCliRepo(): Promise<string> {
  active = await tempRepo({ initialized: true });
  const cfg = await loadConfig(active.root);
  await writeConfig(active.root, {
    ...cfg,
    profile: 'strict',
    codeReview: { ...cfg.codeReview, provider: 'host-cli' },
  } as CadenceConfig);
  const written = await loadConfig(active.root);
  expect(written.profile).toBe('strict');
  expect(written.codeReview.provider).toBe('host-cli');
  return active.root;
}

async function conductionDetail(root: string): Promise<string> {
  const report = await runDoctor(root, ENV);
  const check = report.checks.find((c) => c.name === 'conduction-reachability');
  expect(check).toBeDefined();
  return check?.detail ?? '';
}

describe('runDoctor conduction-reachability wiring (380-01 T2)', () => {
  it('380-01/AC-3: a codex binary from the project .env is reachable in a Claude Code session; a claude one is blocked by session', async () => {
    const root = await strictHostCliRepo();
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv('CADENCE_HOST_CLI_BIN', undefined);
    expect(process.env['CADENCE_HOST_CLI_BIN']).toBeUndefined();
    expect(process.env['CLAUDECODE']).toBe('1');

    await writeFile(join(root, '.env'), 'CADENCE_HOST_CLI_BIN=codex\n');
    const codexDetail = await conductionDetail(root);
    expect(codexDetail).toContain('code-review: reachable');

    await writeFile(join(root, '.env'), 'CADENCE_HOST_CLI_BIN=claude\n');
    const claudeDetail = await conductionDetail(root);
    expect(claudeDetail).toContain('code-review: blocked by session');
  });
});
