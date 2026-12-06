import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MembersService } from './members.service';
import { MemberNumberService } from './member-number.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

describe('MembersService student entitlement verification', () => {
  let service: MembersService;
  const prisma = {
    member: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: PrismaService, useValue: prisma },
        { provide: MemberNumberService, useValue: {} },
        { provide: NotificationsService, useValue: {} },
      ],
    }).compile();
    service = module.get(MembersService);
  });

  it('records verified status, evidence, verifier and an audit entry', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'student-1',
      category: 'STUDENT',
      studentEntitlementStatus: 'UNVERIFIED',
      studentEntitlementEvidenceReference: null,
      studentEntitlementVerifiedAt: null,
      studentEntitlementVerifiedBy: null,
      studentEntitlementVerificationNotes: null,
    });
    const verifiedAt = new Date();
    const tx = {
      member: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'student-1',
          memberNumber: 'KUHRSA-STD-0001',
          category: 'STUDENT',
          studentEntitlementStatus: 'VERIFIED',
          studentEntitlementEvidenceReference: 'storage://student-records/record-1',
          studentEntitlementVerifiedAt: verifiedAt,
          studentEntitlementVerifiedBy: 'super-admin-1',
          studentEntitlementVerificationNotes: 'Admission record checked.',
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    const result = await service.verifyStudentEntitlement(
      'student-1',
      'org-1',
      'super-admin-1',
      {
        evidenceReference: 'storage://student-records/record-1',
        verificationNotes: 'Admission record checked.',
      },
    );

    expect(tx.member.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'student-1',
        organizationId: 'org-1',
        category: 'STUDENT',
      }),
      data: expect.objectContaining({
        studentEntitlementStatus: 'VERIFIED',
        studentEntitlementEvidenceReference: 'storage://student-records/record-1',
        studentEntitlementVerifiedBy: 'super-admin-1',
      }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(result.member.studentEntitlementStatus).toBe('VERIFIED');
  });

  it('rejects entitlement verification for non-student members', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'alumnus-1',
      category: 'ALUMNI',
      studentEntitlementStatus: 'NOT_APPLICABLE',
    });

    await expect(service.verifyStudentEntitlement(
      'alumnus-1',
      'org-1',
      'super-admin-1',
      { evidenceReference: 'record-1' },
    )).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('prevents overwriting an existing verification without a separate review workflow', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'student-2',
      category: 'STUDENT',
      studentEntitlementStatus: 'VERIFIED',
    });

    await expect(service.verifyStudentEntitlement(
      'student-2',
      'org-1',
      'super-admin-1',
      { evidenceReference: 'record-2' },
    )).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
