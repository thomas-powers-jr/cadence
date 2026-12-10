// packages/core/src/handoff/session-pointer.ts
import { basename } from 'node:path';
import { locateFreshestHandoff, readKey } from './locate.js';

/**
 * Phase 366 (rec-20261210-002, D-CH): the freshest SESSION handoff, as the
 * SessionStart banner names it. `path` is repo-relative with forward slashes
 * (never machine-absolute); `label` and `generatedAt` come from the doc's
 * front-matter block only, null when absent there.
 */
export interface SessionHandoffPointer {
  path: string;
  label: string | null;
  generatedAt: string | null;
}

/**
 * The freshest SESSION handoff, chosen by `locateFreshestHandoff` — the same
 * function `cadence resume` serves from — so the banner and `resume` never
 * disagree. Null when there is none. May throw on a filesystem failure; the
 * SessionStart caller wraps it best-effort.
 */
export async function findSessionHandoffPointer(
  root: string,
  lastHandoff: string | null,
): Promise<SessionHandoffPointer | null> {
  const located = await locateFreshestHandoff(root, lastHandoff);
  if (located === null) return null;
  const frontMatter =
    located.content.replace(/^﻿/, '').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---(?:\n|$)/)?.[1] ?? '';
  return {
    path: `.cadence/handoff/${basename(located.path)}`,
    label: readKey(frontMatter, 'label'),
    generatedAt: readKey(frontMatter, 'generated_at'),
  };
}

/** Pure: the one banner line. Whitespace runs are collapsed so it stays one
 *  line; absent parts are left out, and the parenthetical when both are. */
export function renderSessionHandoffPointerLine(pointer: SessionHandoffPointer): string {
  const flat = (v: string): string => v.replace(/\s+/g, ' ').trim();
  const parts: string[] = [];
  if (pointer.label !== null) parts.push(`label: ${flat(pointer.label)}`);
  if (pointer.generatedAt !== null) parts.push(`generated_at: ${flat(pointer.generatedAt)}`);
  const detail = parts.length > 0 ? ` (${parts.join(', ')})` : '';
  return `Session handoff: ${flat(pointer.path)}${detail} — cadence resume replays it`;
}
