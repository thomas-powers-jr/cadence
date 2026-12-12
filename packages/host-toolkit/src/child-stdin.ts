/**
 * Phase 370 (rec-20261211-001): the hook shims write the translated payload
 * into the spawned core's stdin. When core exits before reading it, that
 * write fails asynchronously on the stream (EPIPE on Linux and macOS, EOF on
 * Windows). With no 'error' listener the event is unhandled, the shim crashes
 * with a stack trace, and it exits 1 instead of with core's own exit code.
 *
 * `guardChildStdin` attaches that listener. A closed pipe means core no
 * longer wants its input, which is not the shim's failure: it is ignored, and
 * the shim's exit code stays core's. Any other write error is reported on one
 * stderr line. Neither throws.
 */

/** The stream side the guard needs: an `'error'` event source. */
export interface ErrorEventSource {
  on(event: 'error', listener: (err: Error) => void): unknown;
}

/** Where the guard reports a write error that is not a closed pipe. */
export interface StderrSink {
  write(text: string): unknown;
}

/** Error codes that mean the reader closed its end of the pipe. */
const CLOSED_PIPE_CODES: ReadonlySet<string> = new Set(['EPIPE', 'EOF', 'ECONNRESET']);

/** Attach a persistent `'error'` listener to a child's stdin. */
export function guardChildStdin(stream: ErrorEventSource, stderr: StderrSink): void {
  stream.on('error', (err: Error) => {
    const code = (err as NodeJS.ErrnoException).code;
    if (typeof code === 'string' && CLOSED_PIPE_CODES.has(code)) return;
    stderr.write(`hook shim: stdin write failed: ${err.message}\n`);
  });
}
