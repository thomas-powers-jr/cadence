// Phase 370: a child's stdin that closes before the shim's write lands must
// not crash the shim with an unhandled 'error' event (rec-20261211-001).
import { describe, expect, it } from 'vitest';
import { PassThrough } from 'node:stream';
import { guardChildStdin } from '../src/child-stdin.js';

function sink(): { writes: string[]; write: (text: string) => boolean } {
  const writes: string[] = [];
  return {
    writes,
    write: (text: string) => {
      writes.push(text);
      return true;
    },
  };
}

function codedError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

describe('370-01 guardChildStdin', () => {
  it('370-01/AC-1: ignores a closed-pipe error (EPIPE, EOF) without output', () => {
    const stderr = sink();
    const epipe = new PassThrough();
    guardChildStdin(epipe, stderr);
    expect(() => epipe.emit('error', codedError('write EPIPE', 'EPIPE'))).not.toThrow();

    const eof = new PassThrough();
    guardChildStdin(eof, stderr);
    expect(() => eof.emit('error', codedError('write EOF', 'EOF'))).not.toThrow();

    expect(stderr.writes).toEqual([]);
  });

  it('370-01/AC-2: reports another write error on one stderr line and does not throw', () => {
    const stderr = sink();
    const stream = new PassThrough();
    guardChildStdin(stream, stderr);

    expect(() => stream.emit('error', codedError('denied', 'EACCES'))).not.toThrow();

    expect(stderr.writes).toHaveLength(1);
    expect(stderr.writes[0]?.startsWith('hook shim: ')).toBe(true);
    expect(stderr.writes[0]).toContain('denied');
    expect(stderr.writes[0]?.match(/\n/g)).toHaveLength(1);
  });

  it('keeps handling a second error on the same stream', () => {
    const stderr = sink();
    const stream = new PassThrough();
    guardChildStdin(stream, stderr);
    stream.emit('error', codedError('write EPIPE', 'EPIPE'));
    expect(() => stream.emit('error', codedError('write EPIPE', 'EPIPE'))).not.toThrow();
    expect(() => stream.emit('error', codedError('read ECONNRESET', 'ECONNRESET'))).not.toThrow();
    expect(stderr.writes).toEqual([]);
  });
});
