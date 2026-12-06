import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ElectionApplicationsService } from './election-applications.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('ElectionApplicationsService', () => {
  let service: ElectionApplicationsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      member: { findFirst: jest.fn() },
      electionCycle: { findFirst: jest.fn(), findMany: jest.fn() },
      position: { findFirst: jest.fn(), findMany: jest.fn() },
      electoralCommission: { findUnique: jest.fn() },
      electionApplication: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(),
    };
    service = new ElectionApplicationsService(prisma as PrismaService);
  });

  it('lists only active, operational elective positions and omits the solo Vice Chairperson option', async () => {
    prisma.position.findMany.mockResolvedValue([]);
    await service.listElectivePositions('org-1');
    expect(prisma.position.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-1',
          status: 'ACTIVE',
          operationallyEnabled: true,
          selectionMethod: 'ELECTIVE',
          code: { not: 'VICE_CHAIRPERSON' },
        }),
      }),
    );
  });

  it('shows member nomination cycles only when the nomination window and IEC are active', async () => {
    prisma.electionCycle.findMany.mockResolvedValue([]);
    await service.listOpenCycles('org-1');
    expect(prisma.electionCycle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-1',
          status: 'NOMINATIONS_OPEN',
          commission: { is: { status: 'ACTIVE' } },
          nominationsOpenAt: expect.objectContaining({ lte: expect.any(Date) }),
          nominationsCloseAt: expect.objectContaining({ gt: expect.any(Date) }),
        }),
      }),
    );
  });

  it('rejects an application when nominations are closed', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'member-1' });
    prisma.electionCycle.findFirst.mockResolvedValue({
      id: 'cycle-1',
      nominationsOpenAt: new Date(Date.now() - 60_000),
      nominationsCloseAt: new Date(Date.now() - 1_000),
      status: 'NOMINATIONS_OPEN',
      commission: { status: 'ACTIVE' },
    });

    await expect(
      service.submitMyApplication('org-1', 'user-1', 'cycle-1', { positionId: 'position-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.position.findFirst).not.toHaveBeenCalled();
  });

  it('rejects a standalone Vice Chairperson application', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'member-1' });
    prisma.electionCycle.findFirst.mockResolvedValue({
      id: 'cycle-1',
      nominationsOpenAt: new Date(Date.now() - 60_000),
      nominationsCloseAt: new Date(Date.now() + 60_000),
      status: 'NOMINATIONS_OPEN',
      commission: { status: 'ACTIVE' },
    });
    prisma.position.findFirst.mockResolvedValue({
      id: 'vice-position',
      code: 'VICE_CHAIRPERSON',
      selectionMethod: 'ELECTIVE',
      operationallyEnabled: true,
    });

    await expect(
      service.submitMyApplication('org-1', 'user-1', 'cycle-1', { positionId: 'vice-position' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'VICE_CHAIRPERSON_JOINT_TICKET_ONLY' }),
    });
  });

  it('does not expose an IEC candidate queue to a commissioner from a different cycle', async () => {
    prisma.electoralCommission.findUnique.mockResolvedValue({
      organizationId: 'org-1',
      status: 'ACTIVE',
      commissioners: [{ memberId: 'other-member', status: 'APPROVED' }],
    });
    prisma.member.findFirst.mockResolvedValue({ id: 'actor-member' });

    await expect(
      service.listApplications('org-1', 'actor-user', 'cycle-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.electionApplication.findMany).not.toHaveBeenCalled();
  });

  it('requires the actor to be an approved Commissioner in the same IEC before reviewing', async () => {
    prisma.electionApplication.findFirst.mockResolvedValue({
      id: 'application-1',
      status: 'SUBMITTED',
      memberId: 'candidate-member',
      runningMateMemberId: null,
      position: {
        status: 'ACTIVE',
        operationallyEnabled: true,
        selectionMethod: 'ELECTIVE',
      },
      electionCycle: {
        commission: {
          status: 'ACTIVE',
          commissioners: [{ memberId: 'different-member', status: 'APPROVED' }],
        },
      },
    });
    prisma.member.findFirst.mockResolvedValue({ id: 'actor-member' });

    await expect(
      service.reviewApplication('org-1', 'actor-user', 'application-1', 'UNDER_REVIEW'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'IEC_COMMISSIONER_ONLY' }),
    });
    expect(prisma.electionApplication.update).not.toHaveBeenCalled();
  });

  it('requires a recorded reason when clarification or rejection is issued', async () => {
    prisma.electionApplication.findFirst.mockResolvedValue({
      id: 'application-1',
      status: 'SUBMITTED',
      memberId: 'candidate-member',
      runningMateMemberId: null,
      position: { status: 'ACTIVE', operationallyEnabled: true, selectionMethod: 'ELECTIVE' },
      electionCycle: {
        commission: {
          status: 'ACTIVE',
          commissioners: [{ memberId: 'actor-member', status: 'APPROVED' }],
        },
      },
    });
    prisma.member.findFirst.mockResolvedValue({ id: 'actor-member' });

    await expect(
      service.reviewApplication('org-1', 'actor-user', 'application-1', 'CLARIFICATION_REQUIRED'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'REVIEW_REASON_REQUIRED' }),
    });
    expect(prisma.electionApplication.update).not.toHaveBeenCalled();
  });
});
