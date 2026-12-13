import { isAbsolute, resolve } from 'node:path';
import type { Command } from 'commander';
import { AbstractEventZ } from '@thomas-powers-jr/cadence-types';
import { HookDispatcher } from '../../hooks/dispatcher.js';
import { hasProjectMarker, isRepoTop, resolveHookProjectRoot } from '../../hooks/project-root.js';
import { renderHookResult } from '../../hooks/render-result.js';

export function registerHookCommand(program: Command): void {
  program
    .command('hook <event>')
    .description('Dispatch an abstract hook event (called by host adapter shims)')
    .action(async (eventRaw: string) => {
      // Phase 345: pre-compact must never block a compaction, so even an
      // unexpected failure exits 0 (still with its one stderr line).
      const isPreCompact = eventRaw === 'pre-compact';
      try {
        const parsed = AbstractEventZ.safeParse(eventRaw);
        if (!parsed.success) {
          process.stderr.write(`Unknown hook event: ${eventRaw}\n`);
          process.exitCode = 2;
          return;
        }
        let raw = '';
        if (!process.stdin.isTTY) {
          for await (const chunk of process.stdin) raw += chunk.toString();
        }
        // Phase 374: a host shim sets the working directory to the hook payload's
        // cwd, which can be a project subdirectory; walk up to the project root.
        const root = resolveHookProjectRoot(process.cwd(), hasProjectMarker, isRepoTop) ?? process.cwd();
        const dispatcher = new HookDispatcher(root);
        // pre-compact (phase 345, AC-3): stdin that is not JSON carries no host
        // fields at all, so it must not become a synthetic `{ raw }` payload.
        const parsedPayload = raw ? (isPreCompact ? jsonOrUndefined(raw) : safeJson(raw)) : undefined;
        // Phase 374 (AC-12): Codex names edited files relative to the session's
        // directory, and the handlers rebase only absolute paths onto the root,
        // so from a subdirectory make relative `files` entries absolute here.
        const parsedRaw =
          root === process.cwd() ? parsedPayload : absolutizeFiles(parsedPayload, process.cwd());
        const rawObj = parsedRaw as
          | { agentId?: unknown; agentType?: unknown; compactTrigger?: unknown }
          | undefined;
        const ctx = {
          event: parsed.data,
          cwd: root,
          raw: parsedRaw,
          ...(typeof rawObj?.agentId === 'string' ? { agentId: rawObj.agentId } : {}),
          ...(typeof rawObj?.agentType === 'string' ? { agentType: rawObj.agentType } : {}),
          ...(typeof rawObj?.compactTrigger === 'string'
            ? { compactTrigger: rawObj.compactTrigger }
            : {}),
        };
        const result = await dispatcher.dispatch(parsed.data, ctx);
        // Blocking is delivered as a per-event JSON decision on stdout, exit 0 (not exit-code 2 -- checkpoint 0.4a proved that collapses to a non-blocking 1 on Windows/PowerShell).
        const out = renderHookResult(parsed.data, result);
        if (out.stdout) process.stdout.write(out.stdout);
        if (out.stderr) process.stderr.write(out.stderr);
        if (out.exitCode !== 0) process.exitCode = out.exitCode;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // pre-compact promises one stderr line, so flatten a multi-line message.
        process.stderr.write(
          `hook dispatch failed: ${isPreCompact ? message.replace(/\s*\n\s*/g, ' ') : message}\n`,
        );
        process.exitCode = isPreCompact ? 0 : 1;
      }
    });
}

/**
 * Phase 374 (AC-12): a copy of `payload` whose relative string entries in
 * `files` are resolved against `from`; anything else is returned unchanged.
 */
function absolutizeFiles(payload: unknown, from: string): unknown {
  if (typeof payload !== 'object' || payload === null) return payload;
  const files = (payload as { files?: unknown }).files;
  if (!Array.isArray(files)) return payload;
  return {
    ...payload,
    files: files.map((f: unknown) => (typeof f === 'string' && !isAbsolute(f) ? resolve(from, f) : f)),
  };
}

function jsonOrUndefined(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return { raw };
  }
}
