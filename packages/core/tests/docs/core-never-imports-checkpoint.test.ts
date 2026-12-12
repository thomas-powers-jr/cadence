import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 369 (369-01, T2): checkpoint imports its marker and statusline pattern
// from core, so the dependency arrow is checkpoint -> core. This test pins the
// other direction shut: core never imports the checkpoint package.

const CORE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CORE_SRC = join(CORE_ROOT, 'src');
const CHECKPOINT_ROOT = resolve(CORE_ROOT, '..', 'checkpoint');
const CHECKPOINT_NAME = '@thomas-powers-jr/cadence-checkpoint';

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** Every module specifier in static import/export-from, side-effect import, dynamic import() and require(). */
function moduleSpecifiers(source: string): string[] {
  const patterns = [
    /\b(?:import|export)\s[^'";]*?\bfrom\s*(['"`])([^'"`]+)\1/g,
    /\bimport\s*(['"`])([^'"`]+)\1/g,
    /\bimport\s*\(\s*(['"`])([^'"`]+)\1/g,
    /\brequire(?:\.resolve)?\s*\(\s*(['"`])([^'"`]+)\1/g,
  ];
  const specs: string[] = [];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) {
      if (m[2] !== undefined) specs.push(m[2]);
    }
  }
  return specs;
}

function isInside(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel));
}

/** The specifiers in `source` (a file at `filePath`) that reach the checkpoint package. */
function checkpointImports(source: string, filePath: string): string[] {
  return moduleSpecifiers(source).filter((spec) => {
    if (spec === CHECKPOINT_NAME || spec.startsWith(`${CHECKPOINT_NAME}/`)) return true;
    if (spec.startsWith('.')) return isInside(resolve(dirname(filePath), spec), CHECKPOINT_ROOT);
    return /(?:^|[\\/])packages[\\/]checkpoint(?:[\\/]|$)/.test(spec);
  });
}

describe('core never imports the checkpoint package (phase 369)', () => {
  it('369-01/AC-9: the detector flags each import form that reaches checkpoint', () => {
    // Self-check on synthetic sources placed at a real core path, so a broken
    // detector cannot make the real scan below pass vacuously.
    const at = join(CORE_SRC, 'doctor', 'x.ts');
    expect(checkpointImports(`import { a } from '${CHECKPOINT_NAME}';`, at)).toStrictEqual([CHECKPOINT_NAME]);
    expect(checkpointImports(`import type { A } from "${CHECKPOINT_NAME}/dist/x.js";`, at)).toHaveLength(1);
    expect(checkpointImports(`export { a } from '${CHECKPOINT_NAME}';`, at)).toHaveLength(1);
    expect(checkpointImports(`const m = await import('${CHECKPOINT_NAME}');`, at)).toHaveLength(1);
    expect(checkpointImports(`const m = require('${CHECKPOINT_NAME}');`, at)).toHaveLength(1);
    expect(checkpointImports(`import '../../../checkpoint/src/install.js';`, at)).toHaveLength(1);
    expect(checkpointImports(`import { a } from '../../../checkpoint/src/install.js';`, at)).toHaveLength(1);
    expect(checkpointImports(`import { a } from './checkpoint-hooks.js';`, at)).toStrictEqual([]);
    expect(checkpointImports(`import { a } from '@thomas-powers-jr/cadence-types';`, at)).toStrictEqual([]);
  });

  it('369-01/AC-9: no file under packages/core/src imports the checkpoint package', () => {
    const files = listTsFiles(CORE_SRC);
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.flatMap((file) =>
      checkpointImports(readFileSync(file, 'utf8'), file).map((spec) => `${relative(CORE_ROOT, file)}: ${spec}`),
    );
    expect(offenders).toStrictEqual([]);
  });

  it('369-01/AC-9: core package.json does not depend on the checkpoint package', () => {
    const pkg = JSON.parse(readFileSync(join(CORE_ROOT, 'package.json'), 'utf8')) as Record<
      string,
      Record<string, string> | undefined
    >;
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
      expect(Object.keys(pkg[field] ?? {})).not.toContain(CHECKPOINT_NAME);
    }
  });
});
