import { describe, expect, it } from 'vitest';
import { shareMessage } from './share';

describe('shareMessage', () => {
  it('keeps the plain invite when there are no details', () => {
    expect(shareMessage('Badminton')).toBe('Join me at "Badminton" on Spark');
  });

  it('names the day, time and area, and never a venue', () => {
    const text = shareMessage('Badminton', { when: 'Sat 7:00 am', area: 'Indiranagar' });
    expect(text).toBe('Join me for "Badminton", Sat 7:00 am, near Indiranagar, on Spark');
  });
});
