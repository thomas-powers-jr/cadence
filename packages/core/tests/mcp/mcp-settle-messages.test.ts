// Phase 394 (394-01, T5) — cadence_settle returns the plain-words fields through
// the existing `structuredContent` path; no MCP server change.
import { describe, it, expect, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Fixture } from '@thomas-powers-jr/cadence-testkit';
import type { McpTrustGrant } from '@thomas-powers-jr/cadence-types';
import { buildCadenceMcpServer } from '../../src/mcp/server.js';
import { TOOLS, type ToolDef } from '../../src/mcp/tools.js';
import { computeToolDefHash } from '../../src/mcp/trust/def-hash.js';
import { writeTrustLedger } from '../../src/mcp/trust/store.js';
import { readPackageVersion } from '../../src/version.js';
import { plainWordsRepo } from '../services/__fixtures__/plain-words-repo.js';

interface ToolResult {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
}

async function connect(repoRoot: string): Promise<{ client: Client; close: () => Promise<void> }> {
  const server = buildCadenceMcpServer(repoRoot, '1.7.0-test');
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientTransport);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

/** Same trust-grant seeding as `mcp-server.test.ts` (`grantApprovalBypass`). */
function findTool(name: string): ToolDef {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`tool not found: ${name}`);
  return tool;
}

async function grantApprovalBypass(repoRoot: string, toolName: string): Promise<void> {
  const tool = findTool(toolName);
  const grant: McpTrustGrant = {
    toolName: tool.name,
    capabilityClass: tool.capabilityClass,
    defHash: computeToolDefHash(tool),
    grantedAt: new Date().toISOString(),
    grantedVersion: readPackageVersion(),
    expiresAt: null,
  };
  await writeTrustLedger(repoRoot, { schemaVersion: 1, grants: [grant] });
}

let active: Fixture | null = null;
afterEach(async () => {
  await active?.cleanup();
  active = null;
});

async function settleOverMcp(testCommand: string): Promise<ToolResult> {
  const root = await plainWordsRepo({
    testCommand,
    track: (fx) => {
      active = fx;
    },
  });
  await grantApprovalBypass(root, 'cadence_settle');
  const { client, close } = await connect(root);
  try {
    return (await client.callTool({ name: 'cadence_settle', arguments: { auto: true } })) as unknown as ToolResult;
  } finally {
    await close();
  }
}

describe('cadence_settle structuredContent carries the plain-words fields (phase 394)', () => {
  it('394-01/AC-3: a refusal has causes and messages', async () => {
    const r = await settleOverMcp('node fail.cjs --token=hunter2');
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toMatchObject({
      refusal: {
        at: 'build-test-must-pass',
        causes: [{ kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 }],
      },
      messages: { minimal: 'Not finished yet: the tests failed.' },
    });
  });

  it('394-01/AC-8: a finished settle has messages', async () => {
    const r = await settleOverMcp('node pass.cjs');
    expect(r.isError).not.toBe(true);
    expect(r.structuredContent).toMatchObject({
      settled: '01-01',
      messages: { minimal: 'Finished: 2 of 2 proven.\nNo independent reviewer looked at this work.', full: 'Settled 01-01' },
    });
  });
});
