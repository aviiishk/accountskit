import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { colors } from '../../packages/design-tokens/src/index.ts';

it('CSS, TypeScript and the design system document give the same colours', () => {
  const css = readFileSync('packages/design-tokens/src/tokens.css', 'utf8');
  const doc = readFileSync('AccountsKit-Complete-Design-System.md', 'utf8');
  const documented = new Map(
    [...doc.matchAll(/^\s+`([\w-]+)`\s+`(#[0-9A-F]{6})`/gm)].map((m) => [m[1]!, m[2]!]),
  );
  expect(Object.keys(colors).length).toBeGreaterThan(20);
  for (const [name, hex] of Object.entries(colors)) {
    expect(documented.get(name), name).toBe(hex);
    expect(css, name).toContain(`--color-${name}: ${hex.toLowerCase()};`);
  }
});
