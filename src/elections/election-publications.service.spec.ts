import { ConflictException } from '@nestjs/common';
import { ElectionPublicationsService } from './election-publications.service';

describe('ElectionPublicationsService', () => {
  const organizationId = 'org-1';
  const actorUserId = 'admin-1';
  const cycleId = 'cycle-1';
  const publicationId = 'publication-1';
  let service: ElectionPublicationsService;
  let prisma: any;

  const draftInput = {
    headline: 'Official KUHRSA election notice',
    summary: 'Important information for KUHRSA members.',
    details: 'The official election notice and instructions.',
    timetable: 'Please follow the approved timetable.',
    nominationGuidance: 'Applications must follow the published rules.',
    candidateInformation: 'Verified candidate information will be published.',
    helpContact: 'Contact the KUHRSA Secretariat.',
    visibleFrom: '2027-01-01',
  };

  beforeEach(() => {
    prisma = {
      electionCycle: {
        findFirst: jest.fn().mockResolvedValue({ id: cycleId }),
      },
      electionPublication: {
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: publicationId, electionCycleId: cycleId, status: 'DRAFT',
          headline: draftInput.headline, visibleFrom: new Date('2026-12-31T21:00:00.000Z'),
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: publicationId, electionCycleId: cycleId, status: 'PUBLISHED',
          headline: draftInput.headline, visibleFrom: new Date('2026-12-31T21:00:00.000Z'),
          publicationApprovalReference: 'GA-RES-2026-12', publishedAt: new Date(),
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    service = new ElectionPublicationsService(prisma);
  });

  it('creates an unpublished draft linked to an existing cycle and records the action', async () => {
    await service.createDraft(organizationId, actorUserId, cycleId, draftInput);
    expect(prisma.electionPublication.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId, electionCycleId: cycleId, createdBy: actorUserId,
        status: undefined,
        headline: draftInput.headline,
      }),
    }));
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('rejects a second publication record for the same cycle', async () => {
    prisma.electionPublication.findUnique.mockResolvedValue({ id: 'existing', status: 'DRAFT' });
    await expect(service.createDraft(organizationId, actorUserId, cycleId, draftInput))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.electionPublication.create).not.toHaveBeenCalled();
  });

  it('publishes a draft only with recorded approval evidence', async () => {
    prisma.electionPublication.findFirst.mockResolvedValue({
      id: publicationId, status: 'DRAFT', headline: draftInput.headline,
    });
    await service.publish(organizationId, actorUserId, publicationId, {
      publicationApprovalReference: 'GA-RES-2026-12',
      publicationApprovedAt: '2026-12-01',
    });
    expect(prisma.electionPublication.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: publicationId, organizationId, status: 'DRAFT' },
      data: expect.objectContaining({
        status: 'PUBLISHED',
        publicationApprovalReference: 'GA-RES-2026-12',
        publishedBy: actorUserId,
      }),
    }));
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('does not publish a notice without an approval reference', async () => {
    prisma.electionPublication.findFirst.mockResolvedValue({
      id: publicationId, status: 'DRAFT',
    });
    await expect(service.publish(organizationId, actorUserId, publicationId, {
      publicationApprovalReference: ' ',
      publicationApprovedAt: '2026-12-01',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.electionPublication.updateMany).not.toHaveBeenCalled();
  });

  it('returns only published notices visible by the current date for members', async () => {
    await service.listMemberPublications(organizationId);
    expect(prisma.electionPublication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        organizationId,
        status: 'PUBLISHED',
        visibleFrom: expect.objectContaining({ lte: expect.any(Date) }),
      }),
    }));
  });
});
