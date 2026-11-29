import { describe, expect, it } from 'vitest';
import { reliabilityLine } from './reliability';

describe('reliabilityLine', () => {
  it('hides the line until there is enough history', () => {
    expect(reliabilityLine({ attended: 1, noShows: 1 })).toBeNull();
    expect(reliabilityLine(undefined)).toBeNull();
  });

  it('states how many of the joined Sparks the person came to', () => {
    expect(reliabilityLine({ attended: 9, noShows: 1 })).toBe('Showed up to 9 of 10 Sparks they joined');
  });

  it('shows a clean record too', () => {
    expect(reliabilityLine({ attended: 4, noShows: 0 })).toBe('Showed up to 4 of 4 Sparks they joined');
  });
});
