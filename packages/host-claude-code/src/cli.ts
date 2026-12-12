import { Command } from 'commander';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { installHooks, type InstallOptions } from './install.js';
import { installCommands, type InstallCommandsOptions } from './install-commands.js';
import { routeHookEvent } from './shim.js';
import {
  cwdDivergenceNotice,
  planCoreSpawn,
  planShimCoreSpawn,
  resolveHookShimExit,
  type HookShimOutcome,
} from '@thomas-powers-jr/cadence-host-toolkit';
import { guardChildStdin } from '@thomas-powers-jr/cadence-host-toolkit/child-stdin';
import type { AbstractEvent } from '@thomas-powers-jr/cadence-types';

// Read the real version from package.json so `--version` never drifts.
// Resolves dist/cli.js → ../package.json.
const pkg = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8'),
) as { version: string };

const program = new Command();

program
  .name('cadence-host-claude-code')
  .description('Claude Code host adapter for CADENCE')
  .version(pkg.version);

program
  .command('install')
  .description('Write Claude Code hook entries and slash commands into the project')
  .option('--cwd <dir>', 'project root', process.cwd())
  .option('--command <cmd>', 'base command for the shim (default: "npx @thomas-powers-jr/cadence-host-claude-code")')
  .option('--cadence <cmd>', 'base command the shim uses to invoke core (default: "npx @thomas-powers-jr/cadence-core")')
  .option('--settings <path>', 'settings file path relative to cwd', '.claude/settings.json')
  .option('--no-hooks', 'skip writing hooks to settings.json')
  .option('--no-commands', 'skip writing slash commands to .claude/commands/')
  .option('--local', 'use absolute paths to the local workspace builds (monorepo dogfood)')
  .action(
    async (opts: {
      cwd: string;
      command?: string;
      cadence?: string;
      settings: string;
      hooks: boolean;
      commands: boolean;
      local?: boolean;
    }) => {
      try {
        if (opts.hooks) {
          const installOpts: InstallOptions = { settingsPath: opts.settings };
          if (opts.command !== undefined) installOpts.command = opts.command;
          if (opts.cadence !== undefined) installOpts.cadenceCommand = opts.cadence;
          if (opts.local) installOpts.local = true;
          await installHooks(opts.cwd, installOpts);
          process.stdout.write(`Installed CADENCE hooks → ${opts.cwd}/${opts.settings}\n`);
        }
        if (opts.commands) {
          const cmdOpts: InstallCommandsOptions = {};
          if (opts.cadence !== undefined) cmdOpts.cadenceCommand = opts.cadence;
          if (opts.local) cmdOpts.local = true;
          await installCommands(opts.cwd, cmdOpts);
          process.stdout.write(`Installed CADENCE slash commands → ${opts.cwd}/.claude/commands/\n`);
        }
        process.stdout.write('Start a new Claude Code session to activate.\n');
        if (opts.local) {
          // --local bakes machine-absolute paths into EVERY surface it writes —
          // both the hooks (settings.json) and the slash commands
          // (.claude/commands/cadence-*.md). Name each surface that was actually
          // written so none gets committed by accident. The command files were
          // the silent offender before this enumeration existed: the warning
          // named only settings.json, so machine-absolute command files were
          // committed unflagged and broke on every other clone/machine.
          const surfaces: string[] = [];
          if (opts.hooks) surfaces.push(opts.settings);
          if (opts.commands) surfaces.push('.claude/commands/cadence-*.md');
          if (surfaces.length > 0) {
            process.stderr.write(
              `warning: --local wrote machine-absolute paths into ${surfaces.join(' and ')}. ` +
                'Do NOT commit them — they cannot be resolved on other clones or ' +
                'machines. Add them to .gitignore and re-run `install --local` per ' +
                'machine, or run plain `install` (no --local) to write the portable ' +
                '`cadence` form that is safe to commit.\n',
            );
          }
        }
      } catch (err) {
        process.stderr.write(
          `install failed: ${err instanceof Error ? err.message : String(err)}\n`,
        );
        process.exitCode = 1;
      }
    },
  );

program
  .command('hook')
  .description('Shim invoked by Claude Code hooks: translates stdin and calls cadence hook <event>')
  .option('--cadence <cmd>', 'base command to invoke core (default: "npx @thomas-powers-jr/cadence-core")', 'npx @thomas-powers-jr/cadence-core')
  .option('--core-cli <path>', 'path to the core CLI script; run with this node and no shell (overrides --cadence)')
  .action(async (opts: { cadence: string; coreCli?: string }) => {
    // Phase 345 (AC-6): the exit-code policy lives in host-toolkit's pure
    // resolveHookShimExit — `pre-compact` never blocks a compaction (every
    // non-zero core exit, spawn failure or shim error ends at exit 0 with one
    // stderr line naming the cause); every other event's handling is unchanged.
    let abstractEvent: AbstractEvent | null = null;
    const finish = (outcome: HookShimOutcome): void => {
      const { exitCode, stderr } = resolveHookShimExit(abstractEvent, outcome);
      process.stderr.write(stderr);
      process.exitCode = exitCode;
    };
    try {
      let raw = '';
      if (!process.stdin.isTTY) {
        for await (const chunk of process.stdin) raw += chunk.toString();
      }
      const routed = routeHookEvent(raw);
      abstractEvent = routed.abstractEvent;
      const { translatedStdin } = routed;
      if (abstractEvent === null) return; // exit 0 silently for unmapped events
      // Phase 367: --core-cli runs core with this node and no shell, the
      // path as one argument; it overrides --cadence.
      const planned = planShimCoreSpawn(opts, abstractEvent, process.execPath, (exe, args) =>
        planCoreSpawn(exe, args, process.platform),
      );
      if (!planned.ok) {
        finish({ kind: 'error', message: planned.message });
        return;
      }

      // Honor the hook payload's own `cwd` field (e.g. a worktree-resident
      // session) rather than silently inheriting the shim's own
      // process.cwd(). Falls back to the shim's cwd (by omitting the spawn
      // option) when the payload has no cwd field or names a directory that
      // does not exist on disk — never throws, never changes exit code.
      let payloadCwd: string | undefined;
      try {
        const parsedRaw = JSON.parse(raw) as { cwd?: unknown };
        if (
          typeof parsedRaw.cwd === 'string' &&
          parsedRaw.cwd.length > 0 &&
          existsSync(parsedRaw.cwd)
        ) {
          payloadCwd = parsedRaw.cwd;
        }
      } catch {
        // malformed JSON: fall through to the shim's own process.cwd()
      }
      const shimCwd = process.cwd();
      process.stderr.write(cwdDivergenceNotice(abstractEvent, payloadCwd, shimCwd));

      const { plan } = planned;
      const child = spawn(plan.command, plan.args, {
        stdio: ['pipe', 'inherit', 'inherit'],
        shell: plan.shell,
        ...(payloadCwd !== undefined ? { cwd: payloadCwd } : {}),
      });
      // Phase 370: a core that exits before reading stdin must not crash the
      // shim; its exit code is the shim's.
      guardChildStdin(child.stdin, process.stderr);
      child.stdin.write(translatedStdin);
      child.stdin.end();
      await new Promise<void>((resolve) => {
        child.on('exit', (code) => {
          finish({ kind: 'exit', code });
          resolve();
        });
        child.on('error', (err) => {
          finish({ kind: 'error', message: `shim spawn failed: ${err.message}` });
          resolve();
        });
      });
    } catch (err) {
      finish({
        kind: 'error',
        message: `hook shim failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });

program.parseAsync(process.argv).catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
