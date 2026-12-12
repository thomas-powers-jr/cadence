// Phase 372 (372-01, T2) — MCP picks up a service's `data.refusal` through
// the existing `structuredContent` path; no MCP server change.
import { describe, it, expect, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import type { McpTrustGrant } from '@thomas-powers-jr/cadence-types';
import { buildCadenceMcpServer } from '../../src/mcp/server.js';
import { TOOLS, type ToolDef } from '../../src/mcp/tools.js';
import { computeToolDefHash } from '../../src/mcp/trust/def-hash.js';
import { writeTrustLedger } from '../../src/mcp/trust/store.js';
import { readPackageVersion } from '../../src/version.js';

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
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('MCP structuredContent carries data.refusal (phase 372)', () => {
  it('372-01/AC-13: cadence_draft_approve on a missing draft gains refusal.at draft-not-found', async () => {
    active = await tempRepo({ initialized: true });
    await grantApprovalBypass(active.root, 'cadence_draft_approve');
    const { client, close } = await connect(active.root);
    try {
      const r = (await client.callTool({
        name: 'cadence_draft_approve',
        arguments: { phase: '09-demo', num: '01' },
      })) as unknown as ToolResult;
      expect(r.isError).toBe(true);
      const refusal = r.structuredContent?.refusal as { at?: string } | undefined;
      expect(refusal?.at).toBe('draft-not-found');
      expect(r.content[0]?.text ?? '').toContain('not found');
    } finally {
      await close();
    }
  });
});
