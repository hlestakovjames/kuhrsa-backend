import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MemberActivationStatus,
  MemberSource,
  MemberStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { MembersService } from './members.service';
import { MemberNumberService } from './member-number.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

describe('MembersService', () => {
  let service: MembersService;
  let prisma: {
    member: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      member: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
        {
          provide: MemberNumberService,
          useValue: {},
        },
        {
          provide: NotificationsService,
          useValue: {
            sendMemberWelcome: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<MembersService>(MembersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('does not allow administrative approval to bypass registration activation requirements', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-1',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0001',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-1',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.approve('member-1', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow direct activation of an unverified registration', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-2',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0002',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-2',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.activate('member-2', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
