import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, utimes } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

// Phase 386 (386-01, AC-6, AC-7): settle records the draft-read
// (--allow-stale-draft) and structural-verifier (--allow-open-tasks) bypasses
// in SUMMARY.json.gateBypasses. Fixture helpers are copied from
// tests/cli/draft-read-gate.test.ts (seedDraft, editDraftContent, touchFuture)
// and tests/cli/settle-enum-gates.test.ts (seedBuild); both are file-local.

const CADENCE_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');
const SUMMARY_PATH = '.cadence/phases/01-foundation/01-01-SUMMARY.json';

function run(args: string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], { cwd });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('exit', (code) => resolve({ code: code ?? 0, stdout, stderr }));
  });
}

interface BypassEntry {
  gate: string;
  flag: string;
  reason: string;
  severity: string;
}

async function readGateBypasses(root: string): Promise<BypassEntry[]> {
  const summary = JSON.parse(await readFile(join(root, SUMMARY_PATH), 'utf8')) as {
    gateBypasses?: BypassEntry[];
  };
  return summary.gateBypasses ?? [];
}

// --- copied from tests/cli/draft-read-gate.test.ts ---

async function patchConfig(root: string, patch: Record<string, unknown>): Promise<void> {
  const path = join(root, '.cadence/config.json');
  const cfg = JSON.parse(await readFile(path, 'utf8'));
  await writeFile(path, JSON.stringify({ ...cfg, ...patch }, null, 2));
}

async function seedDraft(
  root: string,
  profile: 'auto' | 'standard' | 'strict',
  tier: 'quick-fix' | 'standard' | 'complex',
): Promise<string> {
  await patchConfig(root, { gates: { sealed: [], evidenceFloor: 'unverified' } });
  const phaseDir = join(root, '.cadence/phases/01-foundation');
  await mkdir(phaseDir, { recursive: true });
  const body = `---\nphase: 01-foundation\nid: 01-01\ntier: ${tier}\nprofile: ${profile}\nstatus: PENDING\n---\n\n# 01-01 — Demo\n\n## Objective\nDemo.\n\n## Acceptance Criteria\n\n### AC-1: ok\nGiven x\nWhen y\nThen z\n\n## Tasks\n\n### T1: do\n- files: \`src/x.ts\`\n- action: a\n- verify: v\n- done: AC-1\n\n## Boundaries\n\n- _(none)_\n`;
  const path = join(phaseDir, '01-01-DRAFT.md');
  await writeFile(path, body);
  return path;
}

async function touchFuture(path: string, msInFuture = 5000): Promise<void> {
  const future = new Date(Date.now() + msInFuture);
  await utimes(path, future, future);
}

async function editDraftContent(path: string): Promise<void> {
  const raw = await readFile(path, 'utf8');
  const edited = raw.replace('## Objective\nDemo.\n', '## Objective\nDemo.\nEdited after approve.\n');
  if (edited === raw) throw new Error('editDraftContent: Objective anchor not found');
  await writeFile(path, edited);
}

// --- copied from tests/cli/settle-enum-gates.test.ts ---

const DRAFT_BODY = `---\nphase: 01-foundation\nid: 01-01\ntier: standard\nprofile: auto\nstatus: PENDING\n---\n\n# 01-01 — Demo\n\n## Objective\nDemo.\n\n## Acceptance Criteria\n\n### AC-1: ok\nGiven x\nWhen y\nThen z\n\n## Tasks\n\n### T1: do\n- files: \`src/x.ts\`\n- action: a\n- verify: v\n- done: AC-1\n\n## Boundaries\n\n- _(none)_\n`;

async function seedBuild(root: string, taskStatus: string): Promise<void> {
  const phaseDir = join(root, '.cadence/phases/01-foundation');
  await mkdir(phaseDir, { recursive: true });
  await writeFile(join(phaseDir, '01-01-DRAFT.md'), DRAFT_BODY);
  await writeFile(
    join(phaseDir, '01-01-PROGRESS.json'),
    JSON.stringify(
      {
        draftId: '01-01',
        tasks: {
          T1: { status: taskStatus, notes: 'n', touchedFiles: [], updatedAt: '2026-05-29T00:00:00.000Z' },
        },
      },
      null,
      2,
    ),
  );
  const statePath = join(root, '.cadence/state.json');
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  state.activePhase = '01-foundation';
  state.activeDraft = '01-01';
  state.loopPosition = 'BUILD';
  state.tier = 'standard';
  state.openDrafts = [{ id: '01-01', since: '2026-05-29T00:00:00.000Z' }];
  state.draftReadAt = null;
  await writeFile(statePath, JSON.stringify(state, null, 2));

  const configPath = join(root, '.cadence/config.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.gates = { ...(config.gates ?? {}), evidenceFloor: 'unverified' };
  await writeFile(configPath, JSON.stringify(config, null, 2));
}

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('settle records gate bypasses in SUMMARY.gateBypasses (phase 386)', () => {
  it('386-01/AC-6: --allow-stale-draft over an edited DRAFT records one warn draft-read entry', async () => {
    active = await tempRepo({ initialized: true });
    const draftPath = await seedDraft(active.root, 'standard', 'standard');
    await run(['draft', 'approve', '01-foundation', '01', '--no-approve'], active.root);
    await run(['done', 'T1', '--notes=ok'], active.root);
    await editDraftContent(draftPath);
    await touchFuture(draftPath, 5000);
    const r = await run(
      ['settle', 'run', '--auto', '--allow-missing-coverage', '--allow-stale-draft'],
      active.root,
    );
    expect(r.code, r.stderr).toBe(0);
    const entries = (await readGateBypasses(active.root)).filter((b) => b.gate === 'draft-read');
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    expect(entry.flag).toBe('--allow-stale-draft');
    expect(entry.severity).toBe('warn');
    expect(entry.reason.startsWith('DRAFT.md was edited after approve (mtime')).toBe(true);
  });

  it('386-01/AC-7: --allow-open-tasks over a PENDING task records one error structural-verifier entry', async () => {
    active = await tempRepo({ initialized: true });
    await seedBuild(active.root, 'PENDING');
    const r = await run(
      ['settle', 'run', '--ac', 'AC-1=pass', '--allow-missing-coverage', '--allow-open-tasks'],
      active.root,
    );
    expect(r.code, r.stderr).toBe(0);
    const entries = (await readGateBypasses(active.root)).filter(
      (b) => b.gate === 'structural-verifier',
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      gate: 'structural-verifier',
      flag: '--allow-open-tasks',
      severity: 'error',
      reason: '1 task(s) not terminal: T1 PENDING',
    });
  });

  it('386-01/AC-7: both flags passed but neither needed records no draft-read or structural-verifier entry', async () => {
    active = await tempRepo({ initialized: true });
    await seedDraft(active.root, 'standard', 'standard');
    await run(['draft', 'approve', '01-foundation', '01', '--no-approve'], active.root);
    await run(['done', 'T1', '--notes=ok'], active.root);
    const r = await run(
      [
        'settle',
        'run',
        '--auto',
        '--allow-missing-coverage',
        '--allow-stale-draft',
        '--allow-open-tasks',
      ],
      active.root,
    );
    expect(r.code, r.stderr).toBe(0);
    const entries = (await readGateBypasses(active.root)).filter(
      (b) => b.gate === 'draft-read' || b.gate === 'structural-verifier',
    );
    expect(entries).toEqual([]);
    // Both gates really ran (and passed without a bypass), so "no entry"
    // proves something rather than reflecting a skipped gate.
    const summary = JSON.parse(await readFile(join(active.root, SUMMARY_PATH), 'utf8')) as {
      gates: { gate: string; status: string }[];
    };
    const statusOf = (g: string) => summary.gates.find((e) => e.gate === g)?.status;
    expect(statusOf('draft-read')).toBe('ran');
    expect(statusOf('structural-verifier')).toBe('ran');
  });
});
