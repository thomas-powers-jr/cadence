import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicVerifier } from '../../src/verify/anthropic-verifier.js';
import type { VerifyInput } from '../../src/verify/verifier.js';

// Phase 378 (378-01): the provider tests elsewhere inject a stub `client`
// object, so none of them runs the SDK's own `messages.parse`. These tests
// build a real `Anthropic` client whose `fetch` is a local stub (offline, no
// network, no API key) and drive `AnthropicVerifier` through it, so an SDK
// bump has a characterization of the behaviors the providers rely on: the
// request's `output_config.format`, `parsed_output`, `usage`, and
// `Anthropic.APIError` on an HTTP error. Written and run on SDK 0.116.0
// before the bump.

type FetchInput = string | URL | Request;

interface Recorded {
  url: string;
  init: RequestInit | undefined;
}

const ONE_AC_INPUT: VerifyInput = {
  acs: [{ id: 'AC-1', given: 'g', when: 'w', then: 't' }],
  tests: {},
  diff: '',
  files: [],
};

function urlOf(input: FetchInput): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function okReply(): Response {
  return new Response(
    JSON.stringify({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-4-6',
      content: [
        { type: 'text', text: '{"verdicts":[{"id":"AC-1","pass":true,"reason":"ok"}]}' },
      ],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function badRequestReply(): Response {
  return new Response(
    JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'bad' } }),
    { status: 400, headers: { 'content-type': 'application/json' } },
  );
}

/** A real SDK client whose `fetch` builds a fresh reply per call and records each request. */
function realClient(reply: () => Response): { client: Anthropic; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const fetch = async (input: FetchInput, init?: RequestInit): Promise<Response> => {
    calls.push({ url: urlOf(input), init });
    return reply();
  };
  const client = new Anthropic({
    apiKey: 'test',
    baseURL: 'https://api.anthropic.com',
    maxRetries: 0,
    fetch,
  });
  return { client, calls };
}

describe('378-01: AnthropicVerifier through a real SDK client with an injected fetch', () => {
  // The SDK constructor reads ANTHROPIC_* variables from the environment:
  // custom headers are merged after its own (and could override
  // `anthropic-version` or the auth header), and a second credential next to
  // `apiKey` changes what it sends. Blank them so these tests are hermetic.
  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', '');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('378-01/AC-2: parses the structured reply into verdicts, provider and usage', async () => {
    const { client } = realClient(okReply);
    const result = await new AnthropicVerifier({ client }).verify(ONE_AC_INPUT);

    expect(result.verdicts).toEqual({ 'AC-1': { pass: true, reason: 'ok' } });
    expect(result.provider).toBe('anthropic');
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });

  it('378-01/AC-3: sends a json_schema output format with a verdicts property to /v1/messages', async () => {
    const { client, calls } = realClient(okReply);
    await new AnthropicVerifier({ client }).verify(ONE_AC_INPUT);

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    expect(call.url).toMatch(/\/v1\/messages$/);
    const body: unknown = call.init?.body;
    expect(typeof body).toBe('string');
    const parsed = JSON.parse(body as string) as {
      output_config?: { format?: { type?: unknown; schema?: { properties?: unknown } } };
    };
    expect(parsed.output_config?.format?.type).toBe('json_schema');
    const properties = parsed.output_config?.format?.schema?.properties;
    expect(typeof properties).toBe('object');
    expect(properties).not.toBeNull();
    expect(Object.keys(properties as object)).toContain('verdicts');
  });

  it('378-01/AC-4: an HTTP 400 rejects with the verifier API error prefix', async () => {
    const { client, calls } = realClient(badRequestReply);
    const err = await new AnthropicVerifier({ client }).verify(ONE_AC_INPUT).then(
      () => undefined,
      (e: unknown) => e,
    );

    // One request: with maxRetries 0 the 400 is not retried.
    expect(calls).toHaveLength(1);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/^AnthropicVerifier API error \(400\)/);
  });

  // SDK 1.0.0's breaking change: the client sends API version 2026-10-21
  // (0.116.0 sent 2023-06-01). The providers send no parameter that version
  // rejects (temperature/top_p/top_k, documents in assistant messages,
  // citations in user messages); this pins which version the request names.
  it('378-01/AC-7: the request carries anthropic-version 2026-10-21', async () => {
    const { client, calls } = realClient(okReply);
    await new AnthropicVerifier({ client }).verify(ONE_AC_INPUT);

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    expect(new Headers(call.init?.headers).get('anthropic-version')).toBe('2026-10-21');
  });

  // SDK 1.x sends the API key as `Authorization: Bearer <key>`; 0.116.0 sent
  // `X-Api-Key: <key>` (`apiKeyAuth` in src/client.ts at sdk-v0.116.0). The
  // Anthropic API accepts both; a gateway behind ANTHROPIC_BASE_URL that reads
  // only X-Api-Key does not.
  it('378-01/AC-8: the API key goes in Authorization: Bearer, with no X-Api-Key header', async () => {
    const { client, calls } = realClient(okReply);
    await new AnthropicVerifier({ client }).verify(ONE_AC_INPUT);

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    const headers = new Headers(call.init?.headers);
    expect(headers.get('authorization')).toBe('Bearer test');
    expect(headers.get('x-api-key')).toBeNull();
  });
});
