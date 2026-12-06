import { getMembershipCycle } from './membership-cycle';

describe('getMembershipCycle', () => {
  it('uses September 1 as the inclusive start boundary', () => {
    const cycle = getMembershipCycle(
      new Date('2026-09-01T00:00:00.000Z'),
      'UTC',
    );

    expect(cycle.membershipYear).toBe('2026/2027');
    expect(cycle.startsAt.toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(cycle.endsAt.toISOString()).toBe('2027-09-01T00:00:00.000Z');
  });

  it('assigns August to the preceding membership year', () => {
    const cycle = getMembershipCycle(
      new Date('2027-08-31T23:59:59.999Z'),
      'UTC',
    );

    expect(cycle.membershipYear).toBe('2026/2027');
  });

  it('assigns September 1 to the new membership year', () => {
    const cycle = getMembershipCycle(
      new Date('2027-09-01T00:00:00.000Z'),
      'UTC',
    );

    expect(cycle.membershipYear).toBe('2027/2028');
  });

  it('uses the organization timezone rather than the server timezone', () => {
    const justBeforeNairobiSeptember = getMembershipCycle(
      new Date('2026-08-31T20:59:59.999Z'),
      'Africa/Nairobi',
    );
    const atNairobiSeptember = getMembershipCycle(
      new Date('2026-08-31T21:00:00.000Z'),
      'Africa/Nairobi',
    );

    expect(justBeforeNairobiSeptember.membershipYear).toBe('2025/2026');
    expect(atNairobiSeptember.membershipYear).toBe('2026/2027');
    expect(atNairobiSeptember.startsAt.toISOString()).toBe(
      '2026-08-31T21:00:00.000Z',
    );
    expect(atNairobiSeptember.endsAt.toISOString()).toBe(
      '2027-08-31T21:00:00.000Z',
    );
  });

  it('uses a half-open interval with the next cycle starting at the prior end', () => {
    const current = getMembershipCycle(
      new Date('2026-12-01T12:00:00.000Z'),
      'UTC',
    );
    const next = getMembershipCycle(
      new Date('2027-09-01T00:00:00.000Z'),
      'UTC',
    );

    expect(current.endsAt.getTime()).toBe(next.startsAt.getTime());
  });

  it('rejects an invalid evaluation date', () => {
    expect(() =>
      getMembershipCycle(new Date('invalid'), 'Africa/Nairobi'),
    ).toThrow('A valid evaluation date is required.');
  });

  it('rejects a missing or invalid IANA timezone', () => {
    expect(() =>
      getMembershipCycle(new Date('2026-10-01T00:00:00.000Z'), ''),
    ).toThrow('A valid IANA organization timezone is required.');

    expect(() =>
      getMembershipCycle(
        new Date('2026-10-01T00:00:00.000Z'),
        'Not/A_Timezone',
      ),
    ).toThrow('A valid IANA organization timezone is required.');
  });
});
