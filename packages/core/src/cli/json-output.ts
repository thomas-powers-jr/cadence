/**
 * `--json` output for the mutating loop commands (phase 372).
 *
 * Under `--json` a command writes exactly one line to stdout: the JSON of a
 * {@link JsonEnvelope}. Everything the command would otherwise print to stdout
 * goes to stderr instead, and stderr keeps its text. A refusal whose service
 * gave no `reason` (a draft gate that printed its own reason to stderr) gets
 * the trimmed stderr written during the run as its reason.
 *
 * `buildJsonEnvelope` is the pure core; `runJsonCommand` is the impure shell
 * that redirects and captures the process streams around a service run.
 */
import { processIO, type CommandIO, type CommandResult } from '../services/io.js';

export interface JsonEnvelopeRefusal {
  at: string;
  reason: string;
}

export interface JsonEnvelope {
  command: string;
  ok: boolean;
  exitCode: number;
  data: Record<string, unknown> | null;
  refusal: JsonEnvelopeRefusal | null;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Build the `--json` envelope from a service result and the stderr captured during its run. */
export function buildJsonEnvelope(command: string, result: CommandResult, stderr: string): JsonEnvelope {
  const exitCode = result.exitCode;
  const data = isPlainObject(result.data) ? result.data : null;
  const fallback = stderr.trim();

  let refusal: JsonEnvelopeRefusal | null = null;
  if (exitCode !== 0) {
    const raw = data?.['refusal'];
    if (isPlainObject(raw) && typeof raw['at'] === 'string') {
      const reason = raw['reason'];
      refusal = {
        at: raw['at'],
        reason: typeof reason === 'string' && reason.trim() !== '' ? reason.trim() : fallback,
      };
    } else {
      refusal = { at: 'unclassified', reason: fallback };
    }
  }

  return { command, ok: exitCode === 0, exitCode, data, refusal };
}

type WriteCallback = (err?: Error | null) => void;
type StreamWrite = (
  chunk: string | Uint8Array,
  encoding?: BufferEncoding | WriteCallback,
  cb?: WriteCallback,
) => boolean;

/** Node ignores `encoding` for a Buffer chunk, so a byte chunk is always read as UTF-8. */
function chunkToString(chunk: string | Uint8Array): string {
  if (typeof chunk === 'string') return chunk;
  return Buffer.from(chunk).toString('utf8');
}

/**
 * Run a command service under `--json`: text meant for stdout goes to stderr,
 * stderr is captured (and still written), and after a normal run one JSON
 * envelope line is written to stdout. Returns the exit code; the caller sets
 * `process.exitCode`. Both stream writes are restored even when `run` throws.
 */
export async function runJsonCommand(
  command: string,
  run: (io: CommandIO) => Promise<CommandResult>,
): Promise<number> {
  const savedStdoutWrite = process.stdout.write as unknown as StreamWrite;
  const savedStderrWrite = process.stderr.write as unknown as StreamWrite;
  let captured = '';

  const toStderr: StreamWrite = (chunk, encoding, cb) =>
    savedStderrWrite.call(process.stderr, chunk, encoding, cb);
  const captureStderr: StreamWrite = (chunk, encoding, cb) => {
    captured += chunkToString(chunk);
    return savedStderrWrite.call(process.stderr, chunk, encoding, cb);
  };

  const io: CommandIO = {
    out: (s) => void toStderr(s),
    // Through the patched process.stderr.write, so it is captured exactly once.
    err: (s) => void process.stderr.write(s),
  };

  let result: CommandResult;
  process.stdout.write = toStderr as unknown as typeof process.stdout.write;
  process.stderr.write = captureStderr as unknown as typeof process.stderr.write;
  try {
    result = await run(io);
  } finally {
    process.stdout.write = savedStdoutWrite as unknown as typeof process.stdout.write;
    process.stderr.write = savedStderrWrite as unknown as typeof process.stderr.write;
  }

  const envelope = buildJsonEnvelope(command, result, captured);
  savedStdoutWrite.call(process.stdout, JSON.stringify(envelope) + '\n');
  return result.exitCode;
}

/**
 * Run a command service from a CLI action. With `--json` the run goes through
 * {@link runJsonCommand} (one envelope line on stdout); without it the service
 * writes to the real process streams exactly as before. Either way a non-zero
 * exit code is set on `process.exitCode`.
 */
export async function runServiceCommand(
  json: boolean | undefined,
  command: string,
  run: (io: CommandIO) => Promise<CommandResult>,
): Promise<void> {
  const exitCode = json === true ? await runJsonCommand(command, run) : (await run(processIO())).exitCode;
  if (exitCode) process.exitCode = exitCode;
}
