import { ConflictException } from '@nestjs/common';
import { resolveUniqueElectionWinners } from './governance.service';

describe('resolveUniqueElectionWinners', () => {
  it('returns the sole highest-vote application for each position', () => {
    const winners = resolveUniqueElectionWinners([
      { positionId: 'chair', candidates: [
        { applicationId: 'app-a', votes: 42 },
        { applicationId: 'app-b', votes: 18 },
      ] },
      { positionId: 'treasurer', candidates: [
        { applicationId: 'app-c', votes: 7 },
      ] },
    ]);

    expect([...winners.entries()]).toEqual([
      ['chair', 'app-a'],
      ['treasurer', 'app-c'],
    ]);
  });

  it('rejects a tied position instead of selecting arbitrarily', () => {
    try {
      resolveUniqueElectionWinners([
        { positionId: 'chair', candidates: [
          { applicationId: 'app-a', votes: 20 },
          { applicationId: 'app-b', votes: 20 },
        ] },
      ]);
      throw new Error('Expected tied result to be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'TIED_POSITION_REQUIRES_DOCUMENTED_IEC_RESOLUTION',
        positionId: 'chair',
      });
    }
  });

  it.each([
    null,
    [],
    [{ positionId: 'chair', candidates: [] }],
    [{ positionId: 'chair', candidates: [{ applicationId: 'app-a', votes: -1 }] }],
    [{ positionId: 'chair', candidates: [{ applicationId: 'app-a', votes: 1.5 }] }],
    [
      { positionId: 'chair', candidates: [{ applicationId: 'app-a', votes: 2 }] },
      { positionId: 'chair', candidates: [{ applicationId: 'app-b', votes: 1 }] },
    ],
    [
      { positionId: 'chair', candidates: [
        { applicationId: 'app-a', votes: 2 },
        { applicationId: 'app-a', votes: 1 },
      ] },
    ],
    [
      { positionId: 'chair', candidates: [{ applicationId: 'app-a', votes: 2 }] },
      { positionId: 'treasurer', candidates: [{ applicationId: 'app-a', votes: 1 }] },
    ],

  ])('rejects malformed tally results: %p', (results) => {
    expect(() => resolveUniqueElectionWinners(results)).toThrow(ConflictException);
  });
});
