import { describe, expect, it } from 'vitest';
import { reachedMilestones } from '../src/modules/milestones/service';

describe('Spark milestones', () => {
  it('celebrates 10, 25 and 50 Sparks, and nothing before 10', () => {
    expect(reachedMilestones(9)).toEqual([]);
    expect(reachedMilestones(10)).toEqual(['sparks_10']);
    expect(reachedMilestones(30)).toEqual(['sparks_10', 'sparks_25']);
    expect(reachedMilestones(50)).toEqual(['sparks_10', 'sparks_25', 'sparks_50']);
  });
});
