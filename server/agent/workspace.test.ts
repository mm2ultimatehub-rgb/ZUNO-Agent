import { describe, expect, it } from 'vitest';
import { normalizeWorkspacePath } from './workspace';

describe('workspace path validation', () => {
  it('accepts source files below the configured workspace', () => {
    expect(normalizeWorkspacePath('src/components/App.tsx')).toBe('src/components/App.tsx');
  });

  it('rejects parent traversal and absolute paths', () => {
    expect(() => normalizeWorkspacePath('../outside.ts')).toThrow();
    expect(() => normalizeWorkspacePath('/tmp/outside.ts')).toThrow();
    expect(() => normalizeWorkspacePath('src/../../outside.ts')).toThrow();
  });

  it('rejects blocked directories and Windows path separators', () => {
    expect(() => normalizeWorkspacePath('node_modules/pkg/index.js')).toThrow();
    expect(() => normalizeWorkspacePath('.git/config.ts')).toThrow();
    expect(() => normalizeWorkspacePath('src\\App.tsx')).toThrow();
  });

  it('rejects unsupported file types and environment files', () => {
    expect(() => normalizeWorkspacePath('src/binary.exe')).toThrow();
    expect(() => normalizeWorkspacePath('.env')).toThrow();
  });
});
