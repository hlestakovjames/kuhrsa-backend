import { ConflictException } from '@nestjs/common';
import { ElectionsService } from './elections.service';

describe('ElectionsService internal IEC officer election', () => {
  it('does not assign an internal officer from a single actor and free-text reference', async () => {
    const service = new ElectionsService({} as any);

    await expect(service.electInternalOffice(
      'org-1',
      'commissioner-user-1',
      'commission-1',
      'commissioner-2',
      'CHAIRPERSON',
      'IEC-MINUTES-001',
    )).rejects.toBeInstanceOf(ConflictException);

    await expect(service.electInternalOffice(
      'org-1',
      'commissioner-user-1',
      'commission-1',
      'commissioner-2',
      'CHAIRPERSON',
      'IEC-MINUTES-001',
    )).rejects.toMatchObject({
      response: { code: 'IEC_INTERNAL_ELECTION_EVIDENCE_CONTRACT_REQUIRED' },
    });
  });
});
