import { describe, expect, it } from 'vitest';
import { scoreMemory } from './memory';

describe('memory relevance scoring', () => {
  it('scores overlapping technical terms', () => {
    expect(scoreMemory('Android Kotlin build error', 'Kotlin Android build failed')).toBeGreaterThan(0.5);
  });

  it('does not match unrelated tasks', () => {
    expect(scoreMemory('Android Kotlin build error', 'Make a playlist for relaxing music')).toBe(0);
  });

  it('handles empty search queries safely', () => {
    expect(scoreMemory('   ', 'anything')).toBe(0);
  });
});
