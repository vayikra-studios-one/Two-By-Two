import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Enforces the architecture rule: gameplay logic in src/core must not depend on
 * Phaser, the DOM or the rendering layer, so it stays testable in plain Node.
 */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('architecture boundary', () => {
  const coreDir = join(__dirname, '..');
  const files = filesUnder(coreDir).filter((f) => !f.includes('__tests__'));

  it.each(files.map((f) => [f.replace(coreDir, 'core')] as const))('%s does not import Phaser or the game layer', (rel) => {
    const src = readFileSync(join(coreDir, rel.replace(/^core/, '')), 'utf8');
    expect(src).not.toMatch(/from ['"]phaser['"]/);
    expect(src).not.toMatch(/from ['"][./]*\/game\//);
    expect(src).not.toMatch(/\b(window|document)\./);
  });
});
